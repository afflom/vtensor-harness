// Move a pure lane guard to the existing producer, reusing the total fold
// from replay. Never move a state mutation across a row or correction.
use quote::ToTokens;
use std::{env, fs, path::Path};
use syn::{parse_quote as ast, visit_mut::VisitMut, Block, Expr, Item, ItemFn, Stmt};

fn function<'a>(file: &'a mut syn::File, name: &str) -> &'a mut ItemFn {
    let mut found = file.items.iter_mut().filter_map(|i| match i {
        Item::Fn(f) if f.sig.ident == name => Some(f),
        _ => None,
    });
    let f = found.next().unwrap();
    assert!(found.next().is_none());
    f
}
fn expression(stmt: &mut Stmt) -> &mut Expr {
    let Stmt::Expr(e, _) = stmt else {
        panic!("expected expression")
    };
    e
}

fn initializer(stmt: &Stmt) -> &Expr {
    let Stmt::Local(local) = stmt else {
        panic!("missing local")
    };
    &local.init.as_ref().unwrap().expr
}

// Derive both factor entry points from one checked primitive. Unprepared
// contractions still apply its guard. Only the witnessed row omits it.
fn factor(file: &mut syn::File) {
    let [implementation] = &mut *file
        .items
        .iter_mut()
        .filter_map(|i| match i {
            Item::Impl(v) if v.self_ty.to_token_stream().to_string() == "Factor" => Some(v),
            _ => None,
        })
        .collect::<Vec<_>>()
    else {
        panic!()
    };
    let [syn::ImplItem::Fn(checked)] = implementation.items.as_mut_slice() else {
        panic!()
    };
    assert_eq!(checked.sig.ident, "new");
    let mut split = checked.clone();
    split.sig.ident = ast!(decompose);
    split.vis = ast!(pub(super));
    let guard = split.block.stmts.remove(0);
    let expected: Stmt = ast!(if !x.is_finite() {
        return None;
    });
    assert_eq!(
        guard.to_token_stream().to_string(),
        expected.to_token_stream().to_string()
    );
    checked.block = ast!({#guard Self::decompose(x)});
    implementation.items.push(syn::ImplItem::Fn(split));

    let fold = function(file, "consume");
    let rhs = fold.sig.inputs.last().unwrap().clone();
    let syn::FnArg::Typed(mut lhs) = rhs else {
        panic!()
    };
    lhs.pat = ast!(left);
    lhs.ty = ast!(impl Fn(f32) -> Option<Factor>);
    fold.sig.inputs.push(syn::FnArg::Typed(lhs));
    // Only discharge the input guard. No change to the accumulator.
    struct Decode(usize);
    impl VisitMut for Decode {
        fn visit_expr_call_mut(&mut self, call: &mut syn::ExprCall) {
            if call.func.to_token_stream().to_string() == "Factor :: new" {
                call.func = ast!(left);
                self.0 += 1;
            }
            syn::visit_mut::visit_expr_call_mut(self, call);
        }
    }
    let mut decode = Decode(0);
    decode.visit_item_fn_mut(fold);
    assert_eq!(decode.0, 1);
    let original = function(file, "reduce");
    let Expr::Call(raw) = expression(&mut original.block.stmts[0]) else {
        panic!()
    };
    raw.args.push(ast!(Factor::new));
}

// Match the replay reduction structurally. Its predicate is pointwise and
// its boolean conjunction does not short circuit, including on invalid lanes.
#[derive(Default)]
struct Witness {
    template: Option<Expr>,
    edges: usize,
}
impl VisitMut for Witness {
    fn visit_expr_mut(&mut self, e: &mut Expr) {
        if let Expr::Call(c) = e {
            if c.func.to_token_stream().to_string() == "radix :: consume" {
                self.edges += 1;
            }
        }
        if let Expr::MethodCall(fold) = e {
            if fold.method == "fold" {
                let Expr::MethodCall(test) = fold.receiver.as_ref() else {
                    panic!()
                };
                let mut signature = fold.clone();
                let Expr::MethodCall(check) = signature.receiver.as_mut() else {
                    panic!()
                };
                assert_eq!(test.method, "map");
                check.receiver = ast!(values);
                let expected: Expr = ast!(values.map(|s| s.is_finite()).fold(true, |ok, v| ok & v));
                assert_eq!(
                    signature.to_token_stream().to_string(),
                    expected.to_token_stream().to_string()
                );
                assert!(self.template.replace(e.clone()).is_none());
                return;
            }
        }
        syn::visit_mut::visit_expr_mut(self, e);
    }
}
struct Lift {
    witness: Expr,
    edges: usize,
}
impl VisitMut for Lift {
    fn visit_block_mut(&mut self, b: &mut Block) {
        if let [source, sink, _, _] = b.stmts.as_slice() {
            if let Stmt::Local(local) = source {
                if local.pat.to_token_stream().to_string() == "mut lanes" {
                    let mut valid = self.witness.clone();
                    let Expr::MethodCall(fold) = &mut valid else {
                        panic!()
                    };
                    let Expr::MethodCall(map) = fold.receiver.as_mut() else {
                        panic!()
                    };
                    *map.receiver = initializer(source).clone();
                    let Expr::Call(mut call) = initializer(sink).clone() else {
                        panic!()
                    };
                    assert_eq!(call.func.to_token_stream().to_string(), "radix :: consume");
                    assert_eq!(call.args[0].to_token_stream().to_string(), "& mut lanes");
                    call.args[0] = ast!(row.iter().copied());
                    call.args.push(ast!(radix::Factor::decompose));
                    *b = ast!({if !(#valid){return None;} #call});
                    self.edges += 1;
                    return;
                }
            }
        }
        syn::visit_mut::visit_block_mut(self, b);
    }
}
fn schedule(file: &mut syn::File) {
    let delta = function(file, "delta");
    let mut replay = Witness::default();
    replay.visit_item_fn_mut(delta);
    let mut pass = Lift {
        witness: replay.template.unwrap(),
        edges: 0,
    };
    pass.visit_item_fn_mut(delta);
    assert!(pass.edges > 0);
    assert_eq!(pass.edges, replay.edges);
    println!("{}", pass.edges);
}
fn main() {
    let root = env::args_os().nth(1).unwrap();
    for (name, apply) in [
        ("radix.rs", factor as fn(&mut syn::File)),
        ("ops.rs", schedule),
    ] {
        let path = Path::new(&root).join(name);
        let mut file = syn::parse_file(&fs::read_to_string(&path).unwrap()).unwrap();
        apply(&mut file);
        fs::write(path, prettyplease::unparse(&file)).unwrap();
    }
}

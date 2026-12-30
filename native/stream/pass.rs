// Compiler pass only. Lift a checked pointwise producer into the consuming
// reduction. The producer's RHS and the entire reduction arithmetic are opaque.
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
fn lift(file: &mut syn::File) {
    let old = function(file, "reduce");
    let mut fold = old.clone();
    old.block = ast!({ consume(x.iter().copied(), y, factor) });
    fold.sig.ident = ast!(consume);
    fold.sig.inputs[0] = ast!(mut x: impl ExactSizeIterator<Item=f32>);
    let [guard, _, outer, ..] = fold.block.stmts.as_mut_slice() else {
        panic!()
    };
    let Expr::If(check) = expression(guard) else {
        panic!()
    };
    let Expr::Binary(test) = check.cond.as_mut() else {
        panic!()
    };
    assert!(matches!(test.op, syn::BinOp::Or(_)));
    test.left = ast!(x.len() == 0);
    let Expr::ForLoop(chunk) = expression(outer) else {
        panic!()
    };
    let Expr::MethodCall(zip) = chunk.expr.as_ref() else {
        panic!()
    };
    assert_eq!(zip.method, "zip");
    let span = zip.args.first().unwrap().clone();
    chunk.pat = ast!(rhs);
    chunk.expr = Box::new(span);
    let Expr::ForLoop(lane) = expression(&mut chunk.body.stmts[0]) else {
        panic!()
    };
    // Right side first: exhausted chunks must never advance the next producer.
    lane.pat = ast!((&b, a));
    lane.expr = ast!(rhs.iter().zip(&mut x));
    file.items.push(Item::Fn(fold));
}

fn producer(stmt: &mut Stmt) -> Expr {
    let Expr::ForLoop(map) = expression(stmt) else {
        panic!("missing producer")
    };
    let [assign] = map.body.stmts.as_mut_slice() else {
        panic!()
    };
    let Expr::Assign(store) = expression(assign) else {
        panic!()
    };
    let result = store.left.clone();
    let (iter, pat, body) = (&map.expr, &map.pat, &map.body);
    ast!((#iter).into_iter().map(|#pat| { #body #result }))
}
struct Fuse<'a> {
    map: &'a Expr,
    folds: usize,
    checks: usize,
}
impl VisitMut for Fuse<'_> {
    fn visit_expr_mut(&mut self, e: &mut Expr) {
        let iter = self.map;
        match e {
            Expr::Call(c) if c.func.to_token_stream().to_string() == "radix :: reduce" => {
                assert_eq!(c.args[0].to_token_stream().to_string(), "row");
                c.func = ast!(radix::consume);
                c.args[0] = ast!(&mut lanes);
                *e = ast!({let mut lanes=#iter; let outcome=#c; if outcome.is_none(){lanes.for_each(drop);} outcome});
                self.folds += 1;
            }
            Expr::MethodCall(c) if c.method == "all" => {
                let predicate = c.args.first().unwrap();
                // A rejected row must still complete all the original stores.
                *e = ast!((#iter).map(#predicate).fold(true,|ok,v|ok & v));
                self.checks += 1;
            }
            _ => syn::visit_mut::visit_expr_mut(self, e),
        }
    }
}
fn consume(map: Expr, mut consumer: Expr, checks: usize) -> Expr {
    let mut pass = Fuse {
        map: &map,
        folds: 0,
        checks: 0,
    };
    pass.visit_expr_mut(&mut consumer);
    assert_eq!((pass.folds, pass.checks), (1, checks));
    consumer
}
fn branch(block: &mut Block, sink: &Expr) {
    let mut last = block.stmts.pop().unwrap();
    let value = consume(producer(&mut last), sink.clone(), 0);
    block.stmts.push(Stmt::Expr(value, None));
}
fn fuse(file: &mut syn::File) {
    let f = function(file, "delta");
    let [.., rows, _] = f.block.stmts.as_mut_slice() else {
        panic!()
    };
    let Expr::ForLoop(rows) = expression(rows) else {
        panic!()
    };
    let [first, mid, second, out] = rows.body.stmts.as_mut_slice() else {
        panic!()
    };
    let Expr::If(branches) = expression(first) else {
        panic!()
    };
    let Stmt::Local(binding) = mid else { panic!() };
    let value = &mut binding.init.as_mut().unwrap().expr;
    branch(&mut branches.then_branch, value);
    let Expr::Block(other) = branches.else_branch.as_mut().unwrap().1.as_mut() else {
        panic!()
    };
    branch(&mut other.block, value);
    *value = Box::new(expression(first).clone());
    let finish = consume(producer(second), expression(out).clone(), 1);
    rows.body.stmts = vec![mid.clone(), Stmt::Expr(finish, None)];
}

fn main() {
    let root = env::args_os().nth(1).unwrap();
    for (name, apply) in [("radix.rs", lift as fn(&mut syn::File)), ("ops.rs", fuse)] {
        let path = Path::new(&root).join(name);
        let mut file = syn::parse_file(&fs::read_to_string(&path).unwrap()).unwrap();
        apply(&mut file);
        fs::write(path, prettyplease::unparse(&file)).unwrap();
    }
}

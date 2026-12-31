// Verification only. Parse before cfg expansion so every target variant is
// visible. Report macro definitions separately from parsed Rust definitions.
use std::{env, fs};
use syn::{
    spanned::Spanned,
    visit::{self, Visit},
    Ident, Type,
};
fn symbol(name: &Ident) -> String {
    let s = name.to_string();
    s.strip_prefix("r#").unwrap_or(&s).into()
}
fn receiver(ty: &Type) -> String {
    match ty {
        Type::Path(p) => symbol(&p.path.segments.last().unwrap().ident),
        Type::Reference(p) => receiver(&p.elem),
        Type::Group(p) => receiver(&p.elem),
        Type::Paren(p) => receiver(&p.elem),
        _ => String::from("<compound>"),
    }
}
struct Definitions {
    file: String,
    owner: String,
}
impl Definitions {
    fn record(&self, kind: &str, name: &str, node: &impl Spanned) {
        let span = node.span();
        assert!(!name.contains(['\n', '\r', '\t']));
        println!(
            "{}\t{}\t{}\t{}\t{}\t{}",
            self.file,
            span.start().line,
            span.end().line,
            kind,
            self.owner,
            name
        );
    }
}
impl<'a> Visit<'a> for Definitions {
    fn visit_item_mod(&mut self, node: &'a syn::ItemMod) {
        for attr in &node.attrs {
            if attr.path().is_ident("path") {
                let syn::Meta::NameValue(meta) = &attr.meta else {
                    panic!("expected module path")
                };
                let syn::Expr::Lit(lit) = &meta.value else {
                    panic!("nonliteral module path")
                };
                let syn::Lit::Str(value) = &lit.lit else {
                    panic!("invalid module path")
                };
                self.record("module", &value.value(), attr);
            }
        }
        visit::visit_item_mod(self, node);
    }
    fn visit_item_impl(&mut self, node: &'a syn::ItemImpl) {
        let previous = std::mem::replace(&mut self.owner, receiver(&node.self_ty));
        visit::visit_item_impl(self, node);
        self.owner = previous;
    }
    fn visit_impl_item_fn(&mut self, node: &'a syn::ImplItemFn) {
        self.record("method", &symbol(&node.sig.ident), node);
        visit::visit_impl_item_fn(self, node);
    }
    fn visit_trait_item_fn(&mut self, node: &'a syn::TraitItemFn) {
        if node.default.is_some() {
            self.record("default", &symbol(&node.sig.ident), node);
        }
        visit::visit_trait_item_fn(self, node);
    }
    fn visit_item_fn(&mut self, node: &'a syn::ItemFn) {
        self.record("function", &symbol(&node.sig.ident), node);
        visit::visit_item_fn(self, node);
    }
    fn visit_expr_closure(&mut self, node: &'a syn::ExprClosure) {
        self.record("closure", "", node);
        visit::visit_expr_closure(self, node);
    }
    fn visit_item_macro(&mut self, node: &'a syn::ItemMacro) {
        if let Some(ident) = &node.ident {
            self.record("macro", &symbol(ident), node);
        }
        visit::visit_item_macro(self, node);
    }
    fn visit_macro(&mut self, node: &'a syn::Macro) {
        let name = symbol(&node.path.segments.last().unwrap().ident);
        match name.as_str() {
            "include" => self.record(
                "include",
                &node
                    .parse_body::<syn::LitStr>()
                    .expect("nonliteral inclusion")
                    .value(),
                node,
            ),
            "asm" | "global_asm" | "naked_asm" => self.record("assembly", &name, node),
            _ => (),
        }
    }
}
fn main() {
    for file in env::args().skip(1) {
        let source = fs::read_to_string(&file).unwrap();
        let tree = syn::parse_file(&source).unwrap_or_else(|error| panic!("{file}: {error}"));
        Definitions {
            file,
            owner: String::new(),
        }
        .visit_file(&tree);
    }
}

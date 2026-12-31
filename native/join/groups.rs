// Resolve the actual reduction domain from the admitted codec.
#[allow(dead_code)]
#[path = "../../prism/products/rows.rs"]
mod rows;
fn main() {
    println!("{}", rows::SUMS);
}

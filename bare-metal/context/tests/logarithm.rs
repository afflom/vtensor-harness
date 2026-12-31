// Read the two immutable Verdant tables independently of the compiler.
#![allow(dead_code, unused_attributes)]
#[path = "../../inputs/reference_log_coefficient.rs"]
mod coefficient;
#[path = "../../inputs/reference_log_instruction.rs"]
mod instruction;
fn main() {
    let constants: u64 = std::env::args().nth(1).unwrap().parse().unwrap();
    for i in 0..constants {
        println!("{:016x}", coefficient::run(i));
    }
    for i in 0.. {
        let Some((op, (a, b))) = instruction::run(i) else {
            break;
        };
        println!("{op} {a} {b}");
    }
}

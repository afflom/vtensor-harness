//! Exercise the same cost observations used in the Qwen backend on all
//! targets. Times in this fixture are synthetic, in one common clock unit.
#![no_std]
extern crate disclosed as product;
#[path = "../prism/products/admission.rs"]
mod admission;
#[path = "../prism/products/ordered.rs"]
pub mod ordered;
use admission::{History, Quote};
use product::{Choice, Demand};

pub fn check() {
    let exposure = product::exposure::Exposure::settle(1440, 12);
    assert_eq!(exposure.charge(20, 60, 12), Some(480));
    assert_eq!(exposure.charge(20, 120, 12), Some(240));
    assert_eq!(exposure.charge(20, 60, 0), None);
    let mut quote = Quote::default();
    assert!(quote.prices().is_none());
    for (mode, ns) in [
        (Choice::Direct, 90),
        (Choice::Indexed, 75),
        (Choice::Borrow, 35),
        (Choice::Prepare, 95),
    ] {
        quote.observe(mode, ns).unwrap();
    }
    let mut forecast = History::default();
    assert!(!forecast.returns(1, u64::MAX));
    forecast.visit(1).unwrap();
    assert!(!forecast.returns(1, u64::MAX));
    assert!(forecast.visit(0).is_none());
    assert!(forecast.visit(1).is_none());
    assert!(!forecast.returns(3, 1));
    assert!(forecast.returns(3, 2));
    assert!(!forecast.returns(3, 0));
    let mut cold_quote = Quote::default();
    assert_eq!(cold_quote.encoded(), None);
    cold_quote.observe(Choice::Direct, 90).unwrap();
    assert_eq!(cold_quote.encoded(), None);
    cold_quote.observe(Choice::Indexed, 70).unwrap();
    assert_eq!(cold_quote.encoded(), Some(Choice::Indexed));
    assert!(cold_quote.prices().is_none());
    cold_quote.observe(Choice::Direct, 20).unwrap();
    assert_eq!(cold_quote.encoded(), Some(Choice::Direct));
    assert!(cold_quote.prices().is_none());
    let p = quote.prices().unwrap();
    // A fast fused timing cannot manufacture future demand.
    let noisy = product::Economics {
        construction: 0,
        ..p
    };
    let mut cold = History::default();
    assert_eq!(cold.select(noisy, false, 1, 2), Some(Choice::Indexed));
    assert_eq!(cold.select(noisy, false, 4, 2), Some(Choice::Indexed));
    assert_eq!(cold.select(noisy, false, 5, 2), Some(Choice::Prepare));
    assert_eq!(p.construction, 60);
    let mut history = History::default();
    let other = Demand {
        preparation: 55,
        transport: 10,
        last: 2,
        interval: None,
        next: None,
    };
    assert_eq!(history.select(p, false, 1, 2), Some(Choice::Indexed));
    // A cold coordinate has no observed interval, even if expensive.
    assert!(!history.displaces(history.demand(2, 100, 0), other).unwrap());
    assert_eq!(history.select(p, false, 2, 2), Some(Choice::Prepare));
    let current = history.demand(2, 60, 0);
    assert!(!history.displaces(current, other).unwrap());
    let transferred = history.demand(2, 60, 7);
    assert!(history.displaces(transferred, other).unwrap());
    assert!(!history
        .displaces(
            transferred,
            Demand {
                next: Some(3),
                ..other
            }
        )
        .unwrap());
    assert!(history.displaces(history.demand(4, 60, 0), other).unwrap());
    history.published();
    // Retire immediately. The next use cannot spend the previous grant's
    // admission credit twice. The following reuse can earn it again.
    assert_eq!(history.select(p, false, 3, 2), Some(Choice::Indexed));
    assert_eq!(history.select(p, false, 4, 2), Some(Choice::Prepare));
    history.published();
    assert_eq!(history.select(p, true, 5, 2), Some(Choice::Borrow));
    quote.observe(Choice::Prepare, 215).unwrap();
    let expensive = quote.prices().unwrap();
    assert_eq!(expensive.construction, 120);
    assert_eq!(
        history.select(expensive, false, 6, 2),
        Some(Choice::Indexed)
    );
    assert_eq!(
        history.select(expensive, false, 7, 2),
        Some(Choice::Indexed)
    );
    assert_eq!(
        history.select(expensive, false, 8, 2),
        Some(Choice::Indexed)
    );
    assert_eq!(
        history.select(expensive, false, 11, 2),
        Some(Choice::Indexed)
    );
    quote.observe(Choice::Borrow, 165).unwrap();
    assert_eq!(
        history.select(quote.prices().unwrap(), true, 12, 2),
        Some(Choice::Indexed)
    );
    quote.observe(Choice::Direct, 10).unwrap();
    assert_eq!(
        history.select(quote.prices().unwrap(), true, 13, 2),
        Some(Choice::Direct)
    );
}

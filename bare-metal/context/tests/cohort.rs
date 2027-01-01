// Independent finite workload. The exact same ordered lookup, partition,
// support, table and delivery programs are linked into the guest.
#![allow(dead_code)]
extern crate alloc;
macro_rules! report { ($($x:tt)*)=>{let _=format_args!($($x)*);}; }
use std::{cell::OnceCell, rc::Rc};
#[path = "../src/demand.rs"]
mod demand;
#[path = "../.local/system/platform.rs"]
mod platform;
#[path = "../src/reuse.rs"]
mod reuse;
use reuse::{Key, Operator};
type V = Vec<f32>;
mod dispatch {
    pub const PACKET_CLASSES: usize = 2;
}
mod prism_products {
    pub const LANES: usize = 2;
}
mod packed {
    pub use super::prism_products::LANES;
    pub const SUMS: usize = LANES;
    pub const CORRECTION_PRODUCTS: usize = SUMS;
    pub const FACTOR_MASK: u8 = 3;
    pub type Packet = (f32, ());
    pub type Group = (f32, [i8; LANES], [i16; SUMS]);
    fn unpack(s: &[i16; SUMS]) -> [i16; SUMS] {
        *s
    }
    pub trait ResidueInput {
        type Header;
        fn header(minima: [u8; SUMS]) -> Self::Header;
        fn group(&self) -> &Group;
        fn minimum(&self, header: &Self::Header) -> i32;
    }
    mod partial {
        use super::{Group, FACTOR_MASK, LANES, SUMS};
        include!("../.local/system/algebra.rs");
        include!("../.local/system/support.rs");
    }
    pub use partial::{Bound, Terms};
}
struct Packet<'a> {
    x: &'a [f32],
    keys: [Key; 2],
    terms: OnceCell<Vec<packed::Terms>>,
}
impl<'a> Packet<'a> {
    fn new(x: &'a [f32]) -> Self {
        let a = [x[0] as i8, x[1] as i8];
        Self {
            x,
            keys: [
                Key::Dense(Rc::new(x.to_vec())),
                Key::Grouped(Rc::new(vec![(1., a, a.map(i16::from))])),
            ],
            terms: OnceCell::new(),
        }
    }
    fn key(&self, class: usize, _: &mut Receipt) -> &Key {
        &self.keys[class]
    }
}
impl Key {
    fn grouped_view(&self) -> &[packed::Group] {
        let Self::Grouped(g) = self else { panic!() };
        g
    }
}
#[derive(Default)]
struct Arena(usize);
impl Arena {
    fn settle(&mut self) {}
    fn discretionary(&self) -> usize {
        self.0
    }
}
#[derive(Default)]
struct Price;
impl Price {
    fn worth(&self, _: usize, _: u64) -> bool {
        true
    }
}
#[derive(Default)]
struct Receipt {
    window: PriceWindow,
    projections: usize,
    streamed_bytes: usize,
    stream: u64,
    reused: usize,
    mixtures: usize,
    skipped_bytes: usize,
    retained: usize,
    demands: usize,
    consumers: usize,
    required_bytes: usize,
    partial_built: usize,
    partial_bound: usize,
    partial_rows: usize,
    partial_ticks: u64,
    partitions: usize,
}
#[derive(Default)]
struct Store {
    prices: PriceHistory,
    receipt: Receipt,
    products: reuse::Products,
    arena: Arena,
    price: Price,
}
impl Default for PriceHistory {
    fn default() -> Self {
        PriceHistory::activate(PriceScope::bind([0; 32], 1, 1))
    }
}
struct Frontier<'a> {
    db: &'a mut Store,
    reserve: usize,
    history_charge: usize,
    composing: bool,
}
struct Operand {
    weight: Weight,
    through: usize,
}
#[derive(Copy, Clone)]
struct Weight {
    fmt: u32,
    n: usize,
    rows: usize,
    len: usize,
    off: usize,
    group: bool,
}
mod projection {
    use super::*;
    pub struct Projection<'a> {
        pub db: &'a mut Store,
        pub weight: Weight,
        pub through: usize,
        pub consumers: usize,
    }
}
fn fixture_format() -> u32 {
    ContractionCosts::FORMATS[0]
}
fn ticks() -> u64 {
    0
}
fn operand(off: usize, group: bool, rows: usize) -> Operand {
    Operand {
        weight: Weight {
            fmt: fixture_format(),
            n: 2,
            rows,
            len: rows * 2,
            off,
            group,
        },
        through: 0,
    }
}
impl Weight {
    fn kernel(self) -> Self {
        self
    }
    fn class(self) -> usize {
        self.group.into()
    }
    fn correction(self) -> bool {
        self.group
    }
    fn columns(self, i: usize) -> [u8; 2] {
        [(self.off + i) as u8 & 3, i as u8 & 3]
    }
    fn execute(self, p: projection::Projection, src: &[&Key]) -> Vec<V> {
        assert_eq!(src.len(), p.consumers);
        src.iter()
            .map(|k| {
                (0..self.rows)
                    .map(|i| {
                        let [a, b] = self.columns(i).map(f32::from);
                        match k {
                            Key::Dense(x) => x[0] * a + x[1] * b,
                            Key::Grouped(g) => f32::from(g[0].1[0]) * a + f32::from(g[0].1[1]) * b,
                            _ => panic!(),
                        }
                    })
                    .collect()
            })
            .collect()
    }
    fn partial(self, p: projection::Projection, src: &[&[packed::Bound]]) -> Vec<V> {
        assert_eq!(src.len(), p.consumers);
        src.iter()
            .map(|v| {
                (0..self.rows)
                    .map(|i| v[0].1.evaluate(&self.columns(i)) as f32)
                    .collect()
            })
            .collect()
    }
}
include!("../.local/system/resolution.rs");
include!("../.local/system/cohort.rs");
mod resident {
    use super::*;
    const SURFACE_ID: [u8; 32] = [0; 32];
    mod team {
        pub fn width() -> usize {
            1
        }
    }
    fn frequency() -> u64 {
        1
    }
    include!("../.local/system/economy.rs");
}

#[test]
fn disclosed_misses() {
    // All hit subsets, both authorities, interleaved codecs and aliases
    // that are equivalent only after quantization. Force both realizations.
    for capacity in [0, usize::MAX] {
        for private in [false, true] {
            for hits in 0usize..8 {
                let mut store = Store::default();
                store.arena.0 = capacity;
                let mut f = Frontier {
                    db: &mut store,
                    reserve: 0,
                    history_charge: 0,
                    composing: private,
                };
                let packets = [
                    Packet::new(&[-2., 1.]),
                    Packet::new(&[3., 4.]),
                    Packet::new(&[1., 0.]),
                    Packet::new(&[-2.25, 1.]),
                ];
                let inputs = packets.each_ref();
                let rows = packed::Terms::COUNT / packed::Terms::PER_ROW + 1;
                for (i, p) in inputs[..3].iter().enumerate() {
                    if hits & (1 << i) != 0 {
                        f.apply([operand(0, true, rows)], &[p]);
                    }
                }
                let before = f.db.receipt.reused;
                let built = f.db.receipt.partial_built;
                let actual = f.apply(
                    [
                        operand(0, true, rows),
                        operand(2, false, rows),
                        operand(4, true, rows),
                    ],
                    &inputs,
                );
                for (j, off) in [0, 2, 4].into_iter().enumerate() {
                    let w = operand(off, j != 1, rows).weight;
                    let keys = packets
                        .iter()
                        .map(|p| &p.keys[w.class()])
                        .collect::<Vec<_>>();
                    assert_eq!(actual[j], f.evaluate(operand(off, j != 1, rows), &keys));
                }
                assert_ne!(actual[1][0], actual[1][3]);
                assert_eq!(actual[0][0], actual[0][3]);
                let r = &f.db.receipt;
                let price = &f.db.prices.rates.0[0];
                assert_eq!(
                    price.iter().map(|p| p.lookup.count).sum::<u128>(),
                    r.partial_rows as u128
                );
                assert_eq!(
                    price.iter().map(|p| p.bind.count).sum::<u128>(),
                    r.partial_bound as u128
                );
                assert_eq!(
                    price.iter().map(|p| p.build.count).sum::<u128>(),
                    r.partial_built as u128
                );
                let sample: u128 = price.iter().map(|p| p.lookup.count + p.direct.count).sum();
                let expected = rows
                    * (6 + if private || capacity == 0 {
                        hits.count_ones() as usize
                    } else {
                        0
                    });
                assert_eq!(sample, expected as u128);
                assert!(r.partial_built >= built && r.partial_built <= 3);
                assert_eq!(r.partial_built == 0, capacity == 0);
                assert_eq!(
                    r.reused - before,
                    if private || capacity == 0 {
                        0
                    } else {
                        hits.count_ones() as usize
                    }
                );
            }
        }
    }
}

#[test]
fn collective_only() {
    let mut store = Store::default();
    store.arena.0 = usize::MAX;
    let mut f = Frontier {
        db: &mut store,
        reserve: 0,
        history_charge: 0,
        composing: true,
    };
    let p = Packet::new(&[1., 2.]);
    let bound = packed::Terms::COUNT / packed::Terms::PER_ROW;
    f.apply(
        [
            operand(0, true, bound),
            operand(2, false, 1),
            operand(4, true, 1),
        ],
        &[&p],
    );
    assert_eq!(
        (f.db.receipt.partial_built, f.db.receipt.partial_bound),
        (1, 1)
    );
    assert_eq!(f.db.prices.rates.0[0][0].direct.count, 1);
}

#[test]
fn real_evidence_changes_the_schedule() {
    let mut rates = PlacementRates::default();
    assert!(
        rates
            .resolve(&Default::default(), fixture_format(), 2, 3, 4, 0, true)
            .indexed
    );
    rates.lookup.observe(24, 24);
    rates.bind.observe(6, 6);
    assert!(
        !rates
            .resolve(&Default::default(), fixture_format(), 2, 3, 4, 0, true)
            .indexed
    );
    rates.direct.observe(24, 48);
    assert!(
        rates
            .resolve(&Default::default(), fixture_format(), 2, 3, 4, 0, true)
            .indexed
    );
    assert!(
        !rates
            .resolve(&Default::default(), fixture_format(), 2, 3, 1, 0, true)
            .indexed
    ); // equal ticks, no extra storage
    rates.build.observe(6, 60);
    assert!(
        !rates
            .resolve(&Default::default(), fixture_format(), 2, 3, 4, 2, true)
            .indexed
    );
    assert!(
        rates
            .resolve(&Default::default(), fixture_format(), 2, 3, 4, 0, true)
            .indexed
    );
    rates.lookup.observe(24, 240);
    assert!(
        !rates
            .resolve(&Default::default(), fixture_format(), 2, 3, 4, 0, true)
            .indexed
    );
    rates.direct.observe(24, 480);
    assert!(
        rates
            .resolve(&Default::default(), fixture_format(), 2, 3, 4, 0, true)
            .indexed
    );
}

#[test]
fn provider_evidence_survives_receipt_and_operand_retirement() {
    let mut db = Store::default();
    db.arena.0 = usize::MAX;
    let rows = packed::Terms::COUNT / packed::Terms::PER_ROW + 1;
    let run = |db: &mut Store, values: &[f32]| {
        let mut f = Frontier {
            db,
            reserve: 0,
            history_charge: 0,
            composing: true,
        };
        let p = Packet::new(values);
        let result = f.apply([operand(0, true, rows)], &[&p]);
        (p.terms.get().is_some(), result)
    };
    assert!(run(&mut db, &[1., 2.]).0);
    assert!(!run(&mut db, &[3., 4.]).0);
    let initial = db.prices.rates.0[0][0];
    assert!(
        initial
            .resolve(&initial, fixture_format(), 1, 1, rows, 1, true)
            .inherited
    );
    db.receipt = Receipt::default();
    let (made, result) = run(&mut db, &[-1., 2.]);
    assert!(!made);
    assert_eq!(db.receipt.window.reused, 1);
    assert_eq!(db.receipt.partial_built, 0);
    let before = db.receipt.window.begin.unwrap().0[0][0];
    assert_eq!(before.lookup.count, rows as u128);
    assert_eq!(before.direct.count, rows as u128);
    assert_eq!(
        db.prices.rates.0[0][0].since(&before).direct.count,
        rows as u128
    );
    // A fresh authority may have the same model, clock and inputs.
    let mut fresh = Store::default();
    fresh.arena.0 = usize::MAX;
    let (made, cold) = run(&mut fresh, &[-1., 2.]);
    assert!(made);
    assert_eq!(result, cold);
    assert_eq!(fresh.receipt.window.reused, 0);
    assert!(db
        .prices
        .rates
        .0
        .iter()
        .skip(1)
        .all(|p| p[0].direct.count == 0 && p[0].lookup.count == 0));
    assert_eq!(db.prices.rates.0[0][1].lookup.count, 0);
}

#[test]
fn changes_to_physical_prerequisites_invalidate_rates() {
    let initial = PriceScope::bind([0; 32], 1, 1);
    for new in [
        PriceScope {
            surface: [1; 32],
            ..initial
        },
        PriceScope {
            workers: 2,
            ..initial
        },
        PriceScope {
            frequency: 2,
            ..initial
        },
        PriceScope {
            direct: initial.direct + 1,
            ..initial
        },
        PriceScope {
            table: initial.table + 1,
            ..initial
        },
        PriceScope {
            link: initial.link + 1,
            ..initial
        },
    ] {
        let mut bank = PriceHistory::activate(initial);
        bank.rates.0[0][0].lookup.observe(4, 7);
        bank.align(initial);
        assert_eq!(bank.rates.0[0][0].lookup.ticks, 7);
        bank.align(new);
        assert_eq!(bank.rates.0[0][0].lookup.count, 0);
    }
}

#[test]
fn quote_dependencies_define_readiness_and_provenance() {
    let observed = |id: usize, bitmap: usize| {
        let mut result = ObservationRate::default();
        if bitmap & (1 << id) != 0 {
            result.observe(id + 1, (id + 1) as u64);
        }
        result
    };
    let rates = |mask| PlacementRates {
        direct: observed(0, mask),
        lookup: observed(1, mask),
        bind: observed(2, mask),
        build: observed(3, mask),
    };
    for absent in 0..=2 {
        for now in 0..16 {
            for prior in 0..16 {
                if prior & now != prior {
                    continue;
                }
                let work =
                    rates(now).resolve(&rates(prior), fixture_format(), 2, 3, 4, absent, true);
                let covered = now & 6 == 6 && (absent == 0 || now & 8 != 0);
                assert_eq!(work.indexed, !covered);
                assert_eq!(
                    work.inherited,
                    covered && now & 1 != 0 && (prior & 7 != 0 || absent > 0 && prior & 8 != 0)
                );
                assert_eq!(
                    (work.build, work.lookup, work.bind, work.direct),
                    (absent * 3, 24, 6, 24)
                );
            }
        }
    }
}

#[test]
fn inherited_rates_still_participate_after_local_observations() {
    let mut book = PriceHistory::activate(PriceScope::bind([0; 32], 1, 1));
    let mut window = PriceWindow::default();
    for _ in 0..2 {
        let r = book.rates.for_format(fixture_format(), 1);
        r.direct.observe(9, 3);
        r.lookup.observe(9, 4);
        r.bind.observe(1, 1);
        let plan = book.select(&mut window, fixture_format(), 1, 1, 9, 0, true);
        assert!(plan.inherited && !plan.indexed);
    }
    assert_eq!(window.reused, 2);
}

#[test]
fn high_words_survive_combination() {
    let huge = ObservationRate {
        count: 1,
        ticks: u64::MAX,
    };
    let rates = PlacementRates {
        direct: huge,
        lookup: huge,
        bind: huge,
        build: huge,
    };
    let plan = rates.resolve(&rates, fixture_format(), 1, usize::MAX, 1, 1, true);
    assert!(!plan.indexed && plan.inherited);
}

#[test]
fn forced_direct_work_is_evidence_but_never_a_comparison() {
    let mut db = Store::default();
    let format = fixture_format();
    let rates = db.prices.rates.for_format(format, 1);
    rates.lookup.observe(1, 1);
    rates.bind.observe(1, 1);
    rates.direct.observe(usize::MAX, 1);
    let plan = db.placement(format, 1, 2, 1, 0, false);
    assert!(!plan.indexed && !plan.inherited);
    db.settle_direct(plan, resident::DirectTime { direct: 3 });
    assert_eq!(db.receipt.window.reused, 0);
    let after = db.prices.rates.for_format(format, 1);
    assert_eq!(after.direct.count, (usize::MAX as u128) + 2);
    assert_eq!(after.direct.ticks, 4);
    assert_eq!(after.lookup.count, 1);
}

#[test]
fn settlement_carries_its_coordinate_and_support() {
    let mut db = Store::default();
    let format = fixture_format();
    let plan = db.placement(format, 3, 5, 7, 2, true);
    assert!(plan.indexed);
    db.settle_indexed(
        plan,
        resident::IndexedTime {
            lookup: 19,
            bind: 13,
            build: 11,
        },
    );
    let after = db.prices.rates.for_format(format, 3);
    assert_eq!((after.build.count, after.build.ticks), (10, 11));
    assert_eq!((after.bind.count, after.bind.ticks), (15, 13));
    assert_eq!((after.lookup.count, after.lookup.ticks), (105, 19));
    assert_eq!(after.direct.count, 0);
    assert_eq!(db.prices.rates.for_format(format, 1).lookup.count, 0);
}

#[test]
#[should_panic]
fn wrong_realization_cannot_settle() {
    let mut db = Store::default();
    let plan = db.placement(fixture_format(), 3, 5, 7, 2, true);
    assert!(plan.indexed);
    db.settle_direct(plan, resident::DirectTime { direct: 19 });
}

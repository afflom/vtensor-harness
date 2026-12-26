//! Allocation-free lowerings for the three vTensor plans. The provider owns
//! the admitted views and publishes staged state only after success.
include!("exponential.rs");

const FRAC: u32 = f32::MANTISSA_DIGITS - 1;
const HIDDEN: u32 = 1 << FRAC;
const SIGN: u32 = (-0.0f32).to_bits();
const BIAS: i32 = f32::MAX_EXP - 1;
const QUANTUM: u32 = (FRAC as i32 + 1 - f32::MIN_EXP) as u32; // least bit = 2^-QUANTUM
const WORD: usize = u64::BITS as usize;
// Maximum product < 2^(2*MAX_EXP). Even a usize::MAX length reduction
// fits after shifting the smallest possible product to bit zero.
const WORDS: usize =
    (2 * (f32::MAX_EXP as usize + QUANTUM as usize) + usize::BITS as usize).div_ceil(WORD);
type Magnitude = [u64; WORDS];

fn parts(bits: u32) -> (usize, u64) {
    let e = (bits & !SIGN) >> FRAC;
    (
        e.saturating_sub(1) as usize,
        u64::from((bits & (HIDDEN - 1)) | if e == 0 { 0 } else { HIDDEN }),
    )
}

#[inline]
fn add(a: &mut Magnitude, bit: usize, value: u64) {
    let i = bit / WORD;
    let split = (value as u128) << (bit % WORD);
    let (lo, carry) = a[i].overflowing_add(split as u64);
    a[i] = lo;
    let (hi, mut carry) = a[i + 1].overflowing_add((split >> WORD) as u64 + carry as u64);
    a[i + 1] = hi;
    if carry {
        for word in &mut a[i + 2..] {
            (*word, carry) = word.overflowing_add(1);
            if !carry {
                break;
            }
        }
        debug_assert!(!carry);
    }
}
fn window(a: &Magnitude, bit: usize) -> u64 {
    let i = bit / WORD;
    let r = bit % WORD;
    let low = a[i] >> r;
    if r == 0 || i + 1 == WORDS {
        low
    } else {
        low | (a[i + 1] << (WORD - r))
    }
}
/// Exact binary32 UOR contraction. Integer products have no intermediate
/// rounding. Subtract before extracting guard and sticky bits for ties to even.
pub fn contract(x: &[f32], y: &[f32]) -> Option<f32> {
    if x.is_empty() || x.len() != y.len() {
        return None;
    }
    let mut pos = [0; WORDS];
    let mut neg = [0; WORDS];
    for (&a, &b) in x.iter().zip(y) {
        if !a.is_finite() || !b.is_finite() {
            return None;
        }
        let (a, b) = (a.to_bits(), b.to_bits());
        let (ea, ma) = parts(a);
        let (eb, mb) = parts(b);
        add(
            if (a ^ b) & SIGN == 0 {
                &mut pos
            } else {
                &mut neg
            },
            ea + eb,
            ma * mb,
        );
    }
    let sign = if pos.iter().rev().lt(neg.iter().rev()) {
        core::mem::swap(&mut pos, &mut neg);
        SIGN
    } else {
        0
    };
    let mut borrow = false;
    for (p, n) in pos.iter_mut().zip(neg) {
        let (d, b) = p.overflowing_sub(n);
        let (d, c) = d.overflowing_sub(borrow as u64);
        *p = d;
        borrow = b || c;
    }
    let Some(i) = pos.iter().rposition(|&v| v != 0) else {
        return Some(0.0);
    };
    let top = (i + 1) * WORD - 1 - pos[i].leading_zeros() as usize;
    let shift = top.saturating_sub(FRAC as usize).max(QUANTUM as usize);
    let guard = shift - 1;
    let sticky = pos[..guard / WORD].iter().any(|&x| x != 0)
        || pos[guard / WORD] & ((1u64 << (guard % WORD)) - 1) != 0;
    let head = window(&pos, guard);
    let rounded = (head >> 1) + u64::from(head & 1 != 0 && (sticky || head & 2 != 0));
    let bits = (((shift - QUANTUM as usize) as u64) << FRAC) + rounded;
    (bits < u64::from(f32::INFINITY.to_bits())).then(|| f32::from_bits(sign | bits as u32))
}

fn nearest(n: u64, d: u64) -> u64 {
    let q = n / d;
    let twice = (n % d) * 2;
    q + u64::from(twice > d || (twice == d && q & 1 != 0))
}
/// Verdant NaturalExponential.evaluate, specialized to its emitted Q format.
pub fn exponential(x: f32) -> Option<f32> {
    if !x.is_finite() {
        return None;
    }
    let e = x.to_bits() & !SIGN;
    let exponent = e >> FRAC;
    let first = (BIAS + FRAC as i32) as u32 - (UNIT * REDUCTION).ilog2();
    if exponent < first {
        return Some(1.0);
    }
    if exponent > LAST_EXPONENT {
        return Some(if x < 0.0 { 0.0 } else { f32::INFINITY });
    }
    let fixed = u64::from(HIDDEN | (e & (HIDDEN - 1))) << (exponent - first);
    let k = (fixed / LN_TWO) as i32;
    let rem = fixed % LN_TWO;
    let (power, r) = if x < 0.0 {
        (-k - 1, LN_TWO - rem)
    } else {
        (k, rem)
    };
    let normal = f32::MIN_EXP - 1;
    if power < -(QUANTUM as i32) - 1 {
        return Some(0.0);
    }
    if power >= f32::MAX_EXP {
        return Some(f32::INFINITY);
    }
    let residual = nearest(r, REDUCTION);
    let mut y = UNIT;
    for term in (1..=ORDER).rev() {
        y = UNIT + nearest(residual * y, term * UNIT);
    }
    let divisor = (UNIT >> FRAC) << ((normal - power).max(0) as u32);
    let base = ((power - normal).max(0) as u32) << FRAC;
    Some(f32::from_bits(base + nearest(y, divisor) as u32))
}
pub fn sigmoid(x: f32) -> Option<f32> {
    Some(1.0 / (1.0 + exponential(-x)?))
}

// The positive root of a binary32 value is normal. Normalize its integer
// significand, make the exponent even, then round by the exact remainder.
fn inverse_root(x: f32) -> Option<f32> {
    if !x.is_finite() || x <= 0.0 {
        return None;
    }
    let (shift, m) = parts(x.to_bits());
    let high = m.ilog2();
    let exp = shift as i32 + high as i32 - QUANTUM as i32;
    let rad = m << (2 * FRAC - high + (exp & 1) as u32);
    let root = rad.isqrt();
    let sig = root + u64::from(rad - root * root > root);
    Some(1.0 / f32::from_bits((((exp.div_euclid(2) + BIAS - 1) as u32) << FRAC) + sig as u32))
}
/// Read twice to support strided, narrow and in-place views without a copy.
/// The source of a lane must remain valid until its store.
pub fn rms(
    n: usize,
    eps: f32,
    mut read: impl FnMut(usize) -> Option<f32>,
    mut store: impl FnMut(usize, f32) -> Option<()>,
) -> Option<()> {
    if n == 0 || eps < 0.0 {
        return None;
    }
    let mut sum = 0.0f64;
    for i in 0..n {
        let v = read(i)?;
        sum += f64::from(v * v);
    }
    let scale = inverse_root((sum / n as f64) as f32 + eps)?;
    for i in 0..n {
        store(i, read(i)? * scale)?;
    }
    Some(())
}
/// One output lane, with connection order preserved. The view supplies
/// either the per-coordinate gate or the shared weight for each connection.
pub fn hyper(
    count: usize,
    gated: bool,
    scale: f32,
    mut pair: impl FnMut(usize) -> Option<(f32, f32)>,
) -> Option<f32> {
    if count == 0 {
        return None;
    }
    let mut sum = 0.0;
    for h in 0..count {
        let (v, w) = pair(h)?;
        sum += v * if gated { sigmoid(w)? } else { w };
    }
    let result = scale * sum;
    result.is_finite().then_some(result)
}

pub struct Delta<'a> {
    pub key: &'a [f32],
    pub value: &'a [f32],
    pub log_decay: &'a [f32],
    pub gain: f32,
}
/// The replay transition deliberately has no score output. Both transitions
/// use one caller-owned state and at most one vector of scratch, independent
/// of token count. Failure invalidates the unpublished working state.
pub fn delta(
    d: Delta<'_>,
    state: &mut [f32],
    scratch: &mut [f32],
    projection: Option<(&[f32], &mut [f32])>,
) -> Option<()> {
    let n = d.key.len();
    let gates = d.log_decay.len();
    if n == 0
        || n.checked_mul(n)? != state.len()
        || d.value.len() != n
        || (gates != 1 && gates != n)
        || projection
            .as_ref()
            .is_some_and(|(q, out)| q.len() != n || out.len() != n)
        || !d.gain.is_finite()
    {
        return None;
    }
    let factors = scratch.get_mut(..gates)?;
    for (g, &x) in factors.iter_mut().zip(d.log_decay) {
        *g = exponential(x)?;
        if !g.is_finite() {
            return None;
        }
    }
    let scale = inverse_root(n as f32)?;
    let mut projection = projection;
    for (j, (row, &v)) in state.chunks_exact_mut(n).zip(d.value).enumerate() {
        if let [g] = factors {
            for s in &mut *row {
                *s *= *g;
            }
        } else {
            for (s, &g) in row.iter_mut().zip(&*factors) {
                *s *= g;
            }
        }
        let correction = (v - contract(row, d.key)?) * d.gain;
        for (s, &k) in row.iter_mut().zip(d.key) {
            *s += k * correction;
        }
        if let Some((q, out)) = &mut projection {
            out[j] = contract(row, q)? * scale;
        } else if !row.iter().all(|s| s.is_finite()) {
            return None;
        }
    }
    Some(())
}

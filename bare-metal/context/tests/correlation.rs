use super::law;
include!(env!("CORRELATION"));

pub fn check() {
    // The output gain precedes the query in each record. All calls share
    // the same encoded history. Compare to materialized head-first sums.
    let records = [2., 1., -3., 2., 0.25, -1.5, 2., 4., 3., 1., -1., -2.];
    let keys = [[1., 2., 4., -5.], [1.5, 0., 2.25, -1.], [-1., -2., 4., 0.]];
    let values = [[4., 1., 3., 5.], [1., 2., 5., 3.], [-5., -3., 4., -2.]];
    type Trial = Fold<3, 2>;
    let q = Trial::inputs(&records, 2)
        .flatten()
        .copied()
        .collect::<Vec<_>>();
    let mut average = Trial::begin(2);
    for (k, v) in keys.iter().zip(&values) {
        average.push(
            &q,
            &encode(k).collect::<Vec<_>>(),
            &encode(v).collect::<Vec<_>>(),
            0.25,
        );
    }
    let out = average.finish(&records);
    for (h, record) in records.chunks_exact(4).enumerate() {
        let j = if h == 2 { 2 } else { 0 };
        for lane in 0..2 {
            let mut sum = 0.;
            for (k, v) in keys.iter().zip(&values) {
                let score = record[2] * k[j] + record[3] * k[j + 1];
                sum += v[j + lane] * (score * 0.25);
            }
            let expected = (sum / keys.len() as f32) * record[lane];
            assert_eq!(out[h * 2 + lane].to_bits(), expected.to_bits());
        }
    }
    println!("Verified correlation mean with a single carry and reversed projection layout");
}

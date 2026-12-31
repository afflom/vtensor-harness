// Execute the emitted guest projection with an instrumented word capability.
use std::io::{self, BufRead};
fn main() {
    for record in io::stdin().lock().lines() {
        let record = record.unwrap();
        let mut input = record.split_whitespace();
        let [base, limit, config, stride] =
            std::array::from_fn(|_| input.next().unwrap().parse::<usize>().unwrap());
        let data: Vec<u8> = input.map(|s| s.parse().unwrap()).collect();
        let mut previous = 0;
        let result = bank(base, limit, config, stride, |a| {
            let end = a.checked_add(size_of::<usize>()).unwrap();
            assert!(a >= previous && end <= limit);
            previous = end;
            let offset = a.checked_sub(base)?;
            let bytes = data.get(offset..offset.checked_add(size_of::<usize>())?)?;
            Some(usize::from_le_bytes(bytes.try_into().unwrap()))
        });
        match result {
            None => println!("refused"),
            Some(views) => {
                for span in [views.configuration, views.affinities, views.devices, views.payload] {
                    print!("{} {} ", span.start, span.end);
                }
                println!("{} {} {}", views.input, views.secondary, views.heap);
            }
        }
    }
}

// Independent numerical oracle for the generated call schedule. Alternating
// signs make a change in the order of distinct contributions observable.
struct Sensor;
impl Sensor {
    fn split(&self, signal: &[i16]) -> (Vec<i64>, Vec<i64>, i64) {
        let weights=(1..=signal.len()).map(|x| x as i64).collect();
        let indices=signal.iter().map(|&x| i64::from(x)).collect();
        (weights,indices,signal.len() as i64)
    }
    fn calibrate(&self, indices: Vec<i64>, weights: Vec<i64>) -> i64 {
        assert_eq!(indices.len(),weights.len());
        indices.into_iter().zip(weights).fold(0,|s,(x,w)| x*x*w-s)
    }
    fn finish(&self, offset:i64, state:i64) -> i64 { state+offset }
}
fn main(){
    let host=Sensor;
    let input=[i16::MIN,-7,3,0,1,2,-17,i16::MAX];
    for n in 0..=input.len(){
        let x=&input[..n];
        let actual=sample!(host,x);
        let reference:i64=x.iter().enumerate().map(|(i,&v)|{
            let term=i64::from(v).pow(2)*(i+1) as i64;
            if (n-i)%2==0 {-term} else {term}
        }).sum();
        assert_eq!(actual,reference+n as i64);
    }
    println!("Matched {} independent signal observations",input.len()+1);
}

const _:()=assert!(usize::BITS==64);
impl Record {
fn authority(&mut self,a0:&[u8;32],a1:&[u8;32]){
self.0.extend_from_slice(a0);
self.0.extend_from_slice(a1);
}
fn sequence(&mut self,a0:&Vec<usize>,a1:&Vec<usize>){
self.0.extend((a0).len().to_le_bytes());for item in a0 {assert!(*item<lex::count());self.0.extend((item).to_le_bytes());}
self.0.extend((a1).len().to_le_bytes());for item in a1 {assert!(*item<lex::count());self.0.extend((item).to_le_bytes());}
}
fn layer(&mut self,a0:&Vec<f32>,a1:&Vec<f32>,a2:&Vec<Vec<f32>>,a3:&Vec<Vec<f32>>,a4:&Vec<Vec<f32>>){
self.0.extend((a0).len().to_le_bytes());for item in a0 {assert!((*item).is_finite());self.0.extend((item).to_le_bytes());}
self.0.extend((a1).len().to_le_bytes());for item in a1 {assert!((*item).is_finite());self.0.extend((item).to_le_bytes());}
self.0.extend((a2).len().to_le_bytes());for item in a2 {self.0.extend((item).len().to_le_bytes());for item in item {assert!((*item).is_finite());self.0.extend((item).to_le_bytes());}}
self.0.extend((a3).len().to_le_bytes());for item in a3 {self.0.extend((item).len().to_le_bytes());for item in item {assert!((*item).is_finite());self.0.extend((item).to_le_bytes());}}
self.0.extend((a4).len().to_le_bytes());for item in a4 {self.0.extend((item).len().to_le_bytes());for item in item {assert!((*item).is_finite());self.0.extend((item).to_le_bytes());}}
}
fn reference(&mut self,a0:&usize,a1:&Address){
self.0.extend((a0).to_le_bytes());
self.address(&(a1).offset,&(a1).digest);
}
fn address(&mut self,a0:&usize,a1:&[u8;32]){
self.0.extend((a0).to_le_bytes());
self.0.extend_from_slice(a1);
}
fn count(&mut self,a0:&usize){
self.0.extend((a0).to_le_bytes());
}
fn lane(&mut self,a0:&f16){
self.0.extend((a0).to_le_bytes());
}
}
impl Scan<'_> {
fn authority(&mut self)->([u8;32],[u8;32],){
let a0=<[u8;32]>::try_from(self.take(32)).unwrap();
let a1=<[u8;32]>::try_from(self.take(32)).unwrap();
(resident::resolve_contract(a0),a1,)}
fn sequence(&mut self)->(Vec<usize>,Vec<usize>,){
let a0={let n=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());assert!(n<=self.0.len()/(size_of::<usize>()));assert!(n<=CONTEXT);(0..n).map(|_|{let x=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());assert!(x<lex::count());x}).collect::<Vec<_>>()};
let a1={let n=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());assert!(n<=self.0.len()/(size_of::<usize>()));assert!(n<=CONTEXT);(0..n).map(|_|{let x=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());assert!(x<lex::count());x}).collect::<Vec<_>>()};
(a0,a1,)}
fn layer(&mut self)->(Vec<f32>,Vec<f32>,Vec<Vec<f32>>,Vec<Vec<f32>>,Vec<Vec<f32>>,){
let a0={let n=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());assert!(n<=self.0.len()/(size_of::<f32>()));(0..n).map(|_|{let x=f32::from_le_bytes(self.take(size_of::<f32>()).try_into().unwrap());assert!((x).is_finite());x}).collect::<Vec<_>>()};
let a1={let n=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());assert!(n<=self.0.len()/(size_of::<f32>()));(0..n).map(|_|{let x=f32::from_le_bytes(self.take(size_of::<f32>()).try_into().unwrap());assert!((x).is_finite());x}).collect::<Vec<_>>()};
let a2={let n=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());assert!(n<=self.0.len()/(size_of::<usize>()));(0..n).map(|_|{let n=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());assert!(n<=self.0.len()/(size_of::<f32>()));(0..n).map(|_|{let x=f32::from_le_bytes(self.take(size_of::<f32>()).try_into().unwrap());assert!((x).is_finite());x}).collect::<Vec<_>>()}).collect::<Vec<_>>()};
let a3={let n=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());assert!(n<=self.0.len()/(size_of::<usize>()));(0..n).map(|_|{let n=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());assert!(n<=self.0.len()/(size_of::<f32>()));(0..n).map(|_|{let x=f32::from_le_bytes(self.take(size_of::<f32>()).try_into().unwrap());assert!((x).is_finite());x}).collect::<Vec<_>>()}).collect::<Vec<_>>()};
let a4={let n=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());assert!(n<=self.0.len()/(size_of::<usize>()));(0..n).map(|_|{let n=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());assert!(n<=self.0.len()/(size_of::<f32>()));(0..n).map(|_|{let x=f32::from_le_bytes(self.take(size_of::<f32>()).try_into().unwrap());assert!((x).is_finite());x}).collect::<Vec<_>>()}).collect::<Vec<_>>()};
(a0,a1,a2,a3,a4,)}
fn reference(&mut self)->(usize,Address,){
let a0={let x=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());x};
let a1={let (offset,digest)=self.address();Address{offset,digest}};
(a0,a1,)}
fn address(&mut self)->(usize,[u8;32],){
let a0={let x=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());x};
let a1=<[u8;32]>::try_from(self.take(32)).unwrap();
(a0,a1,)}
fn count(&mut self)->(usize,){
let a0={let x=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());x};
(a0,)}
fn lane(&mut self)->(f16,){
let a0={let x=f16::from_le_bytes(self.take(size_of::<f16>()).try_into().unwrap());x};
(a0,)}
}

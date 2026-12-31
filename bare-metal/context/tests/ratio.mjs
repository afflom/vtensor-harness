// Compare the compiled physical comparator to exact fractions. Artificial
// extents exercise high carries without allocating the represented space.
import {readFileSync,writeFileSync} from 'node:fs';
const dir=process.argv[2],file=dir+'/fraction.rs';
const source=readFileSync('.local/system/residency.rs','utf8');
const [method]=source.match(/^    fn compare\([^]*?^    }/m);
writeFileSync(file,`
use std::{cmp::Ordering, io::{self, BufRead}};
struct Product {cost:u64, uses:usize, bytes:usize, last:usize}
struct Input {bytes:usize, results:Count}
struct Count(usize);
impl Count {fn len(&self)->usize { self.0 }}
type Operator=();
type Key=();
struct Products;
impl Products {
${method}
}
fn main(){
    for line in io::stdin().lock().lines(){
        let line=line.unwrap();
        let mut fields=line.split_whitespace().map(|s|s.parse::<usize>().unwrap());
        let mut next=||fields.next().unwrap();
        let mut get=||(
            Product{cost:next() as u64,uses:next(),bytes:next(),last:next()},
            Input{bytes:next(),results:Count(next())},
            next());
        let (a,b,i)=get();
        let (c,d,j)=get();
        let expected=next();
        let value=Products::compare(&(&a,&b,i,&(),&()),&(&c,&d,j,&(),&()),usize::MAX);
        assert_eq!(value, [Ordering::Less,Ordering::Equal,Ordering::Greater][expected], "{}", line);
    }
}
`);
const max=(1n<<64n)-1n;
const cases=[
  [max,3n,1n,0n,1n,1n,0n],[max,2n,1n,0n,1n,1n,1n],
  [1n,1n,1n,1n,1n,3n,0n],[1n,1n,1n,1n,1n,2n,1n],
  [0n,1n,1n,max-1n,1n,1n,1n],[0n,1n,1n,max-1n,1n,1n,2n]
];
for(const k of [1n,2n,3n,1n<<32n,max-1n,max]){
  const row=[max,max,max,max-k,max,max,max];
  cases.push(row);
  for(const field of [0,1,2,4,5,6])cases.push(row.with(field,k));
}
const sign=(a,b)=>a>b?1:a<b?-1:0;
const rate=([ticks,uses,bytes,last,backing,n])=>[ticks*uses*n,(bytes*n+backing)*(max-last)];
function compare(a,b){
  const [p,q]=rate(a),[r,s]=rate(b);
  return sign(p*s,r*q)||sign(a[3],b[3])||sign(a[6],b[6]);
}
const lines=[];
for(const a of cases)for(const b of cases)lines.push([...a,...b,compare(a,b)+1].join(' '));
writeFileSync(dir+'/fractions.txt',lines.join('\n')+'\n');

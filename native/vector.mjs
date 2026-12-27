// Specialize the same vTensor arithmetic wires as vector.mjs on SIMD128
// lanes. Only Literal depends on the supplied range-reduction words.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const program = readFileSync(process.argv[2],'utf8').match(/^fn vector_activation\([\s\S]*?^}/m)?.[0];
const count = Number(program.match(/let mut slots = \[0u64; (\d+)\];/)[1]);
const call = program.match(/vtensor_vector_swiglu::run\(profile, stage as u64, [^)]*\)/)[0]
  .replaceAll(/slots\[(\d+)\]/g,'u64::from(slots[$1][lane].to_bits())');
const source=readFileSync(process.argv[3],'utf8');
for (const step of source.matchAll(/Adt0::C[02]\(([^)]*)\)/g))
  assert.match(step[1],/^\d+u64(, \d+u64)*$/,'Expected compile-time arithmetic wires');
console.log(`
const VECTOR:usize=size_of::<u128>()/size_of::<f32>();
#[inline]
fn map_vector<const PROFILE:u64>(input:[f32;VECTOR],gate:[f32;VECTOR])->Result<[f32;VECTOR],BackendError>{
    use vtensor_vector_swiglu::Adt0::{C0 as Arithmetic,C1 as Literal,C2 as ResultSlot};
    use BackendError::InvalidTensor;
    let mut slots=[[0f32;VECTOR];${count}];
    slots[0]=input;
    slots[1]=gate;`);
for(let stage=0;stage<count;stage++)console.log(`
    {
        let stage=${stage}usize;
        let profile=PROFILE;
        let step=|lane:usize| ${call}.map_err(BackendError::overflow);
        let get=|i:u64|slots.get(i as usize).copied().unwrap_or([f32::from_bits(i as u32);VECTOR]);
        let word=match step(0)? {
            Arithmetic(kind,a,b)=>{
                let (x,y)=(get(a),get(b));
                match kind {
                    0=>core::array::from_fn(|i|x[i]+y[i]),
                    1=>core::array::from_fn(|i|x[i]-y[i]),
                    2=>core::array::from_fn(|i|x[i]*y[i]),
                    3=>core::array::from_fn(|i|x[i]/y[i]),
                    _=>return Err(InvalidTensor),
                }
            }
            Literal(_)=>{
                let mut v=[0f32;VECTOR];
                for (i,x) in v.iter_mut().enumerate(){
                    let Literal(bits)=step(i)? else{return Err(InvalidTensor)};
                    *x=f32::from_bits(bits as u32);
                }
                v
            }
            ResultSlot(n)=>return slots.get(n as usize).copied().ok_or(InvalidTensor),
        };
        *slots.get_mut(stage+3).ok_or(InvalidTensor)?=word;
    }`);
console.log('    Err(InvalidTensor)\n}');

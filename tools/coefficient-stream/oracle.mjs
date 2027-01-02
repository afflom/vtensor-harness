// Extend the grant oracle with a third computation. The original and
// shared accumulators and the poisoned-slot checks are unchanged.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import {stream} from './lower.mjs';
import selected from '../../prism/coefficient-grant/program.json' with {type:'json'};
import {readFileSync} from 'node:fs';

export async function oracle(){
  const file=new URL('../coefficient-grant/oracle.mjs?stream',import.meta.url);
  const next=readFileSync('tools/interleave/check.rs','utf8');
  let trial=replace(next,'let mut b = rows::Accumulator::default();',
    'let mut b = rows::Accumulator::default();\n            let mut c = b;');
  trial=replace(trial,'match (left, right) {',
    'assert_eq!(left.is_some(),c.consume(other,bytes,0.125,x,scales).is_some());\n                match (left, right) {');
  trial=replace(trial,'                    _ => panic!(),\n                }',
    '                    _ => panic!(),\n                }\n                assert_eq!(a.finish().map(f32::to_bits), c.finish().map(f32::to_bits));');
  const hook=registerHooks({load(url,ctx,next){
    const result=next(url,ctx);
    if(url!==file.href)return result;
    let s=Buffer.from(result.source).toString();
    s=replace(s,"read('tools/interleave/check.rs')",JSON.stringify(trial));
    s=replace(s,'expose(prepare(undefined,order))','expose('+JSON.stringify(stream())+')');
    s=replace(s,'let half=core::mem::size_of::<u16>();',String.raw`
            let check = |data: &[u8]| {
                let x = core::array::from_fn(|i| i as i8);
                let sums = core::array::from_fn(|i| i as i16);
                let mut a=original::Accumulator::default();
                let mut b=rows::Accumulator::default();
                let reference=original::Block::prepare(kind,data);
                assert_eq!(reference.is_some(), b.consume(other,data,0.125,&x,&sums).is_some());
                if let Some(weight)=reference {a.apply(&weight,0.125,&x,&sums);}
                assert_eq!(a.finish().map(f32::to_bits), b.finish().map(f32::to_bits));
            };
            let half=core::mem::size_of::<u16>();`);
    s=replace(s,'assert!(slot.prepare(other,&raw[..len]).is_none());',
      'check(&raw[..len]);assert!(slot.prepare(other,&raw[..len]).is_none());');
    s=replace(s,'checked+=1;', 'check(&raw[..size]);checked+=1;');
    return {...result,source:s};
  }});
  const reference=await import(file).finally(()=>hook.deregister());
  return reference.oracle(selected.order);
}
if(import.meta.main)console.log(JSON.stringify(await oracle()));

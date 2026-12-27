// Bind the typed vTensor program to each admitted map profile once at
// build time. Only C1 (range reduction) may inspect activation words.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const [, , runner, typed] = process.argv;
const source = readFileSync(typed,'utf8');
const program = readFileSync(runner,'utf8').match(/^fn vector_activation\([\s\S]*?^}/m)[0];
const capacity = Number(program.match(/let mut slots = \[0u64; (\d+)\];/)[1]);
const first = Number(program.match(/slots.get_mut\(stage \+ (\d+)\)/)[1]);
const args = program.match(/::run\(profile, stage as u64, ([^)]+)\)/)[1].split(', ')
  .map(s=>Number(s.match(/^slots\[(\d+)\]$/)[1]));
assert.match(source,/pub fn run\([^)]+\) -> R<Adt0> \{\s*f0\(p0, p1, p2, p3, p4\)\s*}/);
const lines=source.match(/^pub fn f0\([^{]+\{\n([\s\S]*?)^}/m)[1].trim().split('\n').map(s=>s.trim());
let cursor=0;
function parse() {
  const line=lines[cursor++];
  const comparison=line.match(/^let (a\d+) = v([01]);$/);
  if (comparison) {
    const [,a,selector]=comparison;
    const [,b,constant]=lines[cursor++].match(/^let (a\d+) = (\d+)u64;$/);
    const [,cmp,left,right]=lines[cursor++].match(/^if nat_(eq|lt)\((a\d+), (a\d+)\) \{$/);
    assert.deepEqual([left,right],[a,b]);
    const yes=parse();
    assert.equal(lines[cursor++],'} else {');
    const no=parse();
    assert.equal(lines[cursor++],'}');
    return pair=>{
      const x=BigInt(pair[selector]), y=BigInt(constant);
      return ((cmp==='eq'?x===y:x<y)?yes:no)(pair);
    };
  }
  if (line.startsWith('Ok(Adt0::C1(')) {
    if (line.endsWith('{')) {
      while(cursor<lines.length && lines[cursor]!=='}))') cursor++;
      assert.equal(lines[cursor++],'}))');
    } else assert.ok(line.endsWith('))'));
    return ()=>({kind:'literal'});
  }
  const [,tag,raw]=line.match(/^Ok\(Adt0::C([02])\((\d+u64(?:, \d+u64)*)\)\)$/);
  const words=raw.split(', ').map(s=>Number(s.slice(0,-3)));
  assert.equal(words.length,tag==='2'?1:3);
  assert.ok(words.every(Number.isSafeInteger));
  return ()=>({kind:tag==='2'?'result':'arithmetic',words});
}
const op=parse();
assert.equal(cursor,lines.length);

function emit(profile) {
  const slots=Array(capacity).fill('[0f32;VECTOR]');
  slots[0]='input';
  slots[1]='gate';
  const read=i=>{
    assert.ok(i<=0xffffffff);
    return i<capacity?slots[i]:'[f32::from_bits('+i+');VECTOR]';
  };
  console.log('    '+profile+'=> {');
  for(let stage=0;stage<capacity;stage++) {
    const {kind,words}=op([profile,stage]);
    if(kind==='result'){
      assert.ok(words[0]<capacity);
      console.log('        Ok('+slots[words[0]]+')\n    },');
      return;
    }
    const dst=first+stage;
    assert.ok(dst<capacity);
    const name='s'+dst;
    if(kind==='arithmetic'){
      const [code,a,b]=words;
      const sign=['+','-','*','/'][code];
      assert.ok(sign);
      console.log('        let '+name+': [f32;VECTOR]=core::array::from_fn(|i|'+read(a)+'[i]'+sign+read(b)+'[i]);');
    } else {
      const values=args.map(i=>'u64::from('+read(i)+'[lane].to_bits())');
      console.log('        let mut '+name+'=[0f32;VECTOR];');
      console.log('        for (lane,y) in '+name+'.iter_mut().enumerate(){');
      console.log('            let vtensor_vector_swiglu::Adt0::C1(bits)=vtensor_vector_swiglu::run('+[profile,stage,...values].join(',')+')');
      console.log('                .map_err(BackendError::overflow)? else { return Err(BackendError::InvalidTensor) };');
      console.log('            *y=f32::from_bits(bits as u32);\n        }');
    }
    slots[dst]=name;
  }
  throw Error('Unterminated activation profile '+profile);
}

console.log('const VECTOR:usize=size_of::<u128>()/size_of::<f32>();');
console.log('#[inline]\nfn map_vector<const PROFILE:u64>(input:[f32;VECTOR],gate:[f32;VECTOR])->Result<[f32;VECTOR],BackendError>{');
console.log('    match PROFILE {');
const maps=readFileSync(new URL('./pointwise.rs',import.meta.url),'utf8');
const profiles=new Set([...maps.matchAll(/map_vector::<(\d+)>/g)].map(m=>Number(m[1])));
assert.ok(profiles.size);
for(const profile of profiles) emit(profile);
console.log('    _=>Err(BackendError::InvalidTensor),\n    }\n}');

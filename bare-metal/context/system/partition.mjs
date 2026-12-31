// Derive the scalar action table and scoped delivery program from the
// released grammar. All consumers use the same ordered token projections.
import assert from 'node:assert/strict';
import {automaton,lowerIngress} from './ingress.mjs';
import {inputDomain,adjacency} from './input-domain.mjs';

export function partition(spec,identity,language){
  assert.equal(spec.partition,identity.partition);
  const {source,machine}=automaton(spec,language);
  const {domain,quotient}=spec.delivery;
  assert.deepEqual(domain,{...inputDomain,...adjacency},'unverified delivery law');
  assert.equal(quotient,language.identity(machine),'unverified scalar quotient');
  const ingress=lowerIngress(domain);
  assert.equal(spec.case,'lower');
  assert.deepEqual(spec.resolution,['exact','merge']);
  assert.deepEqual(spec.order,['rank','left']);
  assert.deepEqual(spec.key,['left','vocabulary','right']);
  const vocabulary={piece:'pieces',offset:'offsets',unit:'single',exact:'order',stop:'terminal',
    edge:'pairs',priority:'rank',joined:'output'};
  assert.deepEqual(spec.tables,vocabulary,'unknown lexical view');
  const tables=Object.entries(spec.tables).map(([key,file])=>
    'static '+key.toUpperCase()+':&[u8]=include_bytes!("../'+file+'.bin");');
  const code=[...tables,`pub fn piece(id:usize)->&'static [u8]{
    &PIECE[at(OFFSET,id)..at(OFFSET,id+1)]
}
pub fn end(id:usize)->bool { STOP[id]!=0 }
pub fn count()->usize { STOP.len() }
`,source,ingress.source];
  code.push(`fn unit_id(byte:&u8)->usize{at(UNIT,*byte as usize)}
fn price(e:usize)->usize{at(PRIORITY,e)}
fn replacement(e:usize)->usize{at(JOINED,e)}
fn exact(x:&[u8])->Option<usize>{
    lookup(EXACT.len()/size_of::<u32>(),|i|piece(at(EXACT,i)).cmp(x)).map(|i|at(EXACT,i))
}
fn locate(left:usize,right:usize)->Option<usize>{
    let key=left as u64 * count() as u64 + right as u64;
    let words=EDGE.as_chunks::<{size_of::<u64>()}>().0;
    lookup(words.len(),|i|u64::from_le_bytes(words[i]).cmp(&key))
}`);
  return code.join('\n')+'\n';
}

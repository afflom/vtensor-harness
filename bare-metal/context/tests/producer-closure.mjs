// Exercise the actual lowering boundary, including the lifetime implied by a
// Rust binding. The fixture measures a statement boundary, not guest peak RAM.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {lower} from '../system/workloads.mjs';
import {inspectResults} from './scope-flow.mjs';
const {identity}=await import(resolve(process.env.HARNESS||'../..','src/prism/intent.mjs'));
const read=p=>readFileSync(p,'utf8');
const graph={inputs:{source:'scalar'},nodes:[
  [['x','y'],'split','source'],[['a','b'],'split','source'],[['z'],'combine','x','b']
],observations:{answer:'z'}};
const split={args:['scalar'],returns:['scalar','scalar'],pure:true,
  grants:['left','right'].map(name=>({reads:[name],invokes:[name]}))};
const combine={args:['scalar','scalar'],returns:['scalar'],grants:[{reads:[],invokes:[]}]};
const abi={operations:{split,combine},types:['scalar'],copy:['scalar'],receiver:reads=>'grant('+reads.join(',')+')'};
const result=lower(graph,abi).get('answer');
assert.deepEqual(result.calls,['split','combine']);
for(const key of ['reads','invokes'])assert.deepEqual(result.accesses[0][key],['left','right']);
assert.match(result.source,/grant\(left,right\).split/);

const x=JSON.parse(read('system/decoder.json')).admission.prismModel.facets.desiredState.execution;
const {domain,observations}=x.equivalence.substitutions.scope;
const source=read('.local/system/workloads.rs'),machine=read('.local/system/machine.rs');
const inspect=(text,hashes=observations)=>inspectResults(id=>id,identity,text,machine,domain,x.relations,hashes,[]);
const original=inspect(source);
const macro=text=>text.match(/^macro_rules! state_only .*?^}}; }$/ms)[0];
const prior=macro(original),issued=macro(source);
assert.notEqual(prior,issued);
assert.throws(()=>inspect(original),/unsettled passive lifetime/);
assert.throws(()=>inspect(source,{...observations,state_only:identity({})}),/unbound ordered demand/);
const ports=[...new Set([...issued.matchAll(/Port::(\w+)/g)].map(m=>m[1]))];
const allocator=read('tests/execution-allocation.rs').split('fn main()')[0];
const work=mkdtempSync(join(tmpdir(),'prism-results-'));
try{
  const input=join(work,'test.rs'),output=join(work,'test');
  writeFileSync(input,`#![allow(non_camel_case_types)]
${allocator}
enum Port { ${ports.join(',')} }
struct WorkingSet;
impl WorkingSet { const fn new(_: &[Port]) -> Self {Self} }
struct Layer((),(),&'static WorkingSet);
impl Layer {
    fn prepare_attention(self,n:usize)->(usize,Vec<f32>,Vec<f32>) {
        std::hint::black_box(self.2);
        std::hint::black_box((n,vec![0.;n],vec![0.;n]))
    }
    fn advance_state(self,n:usize,x:Vec<f32>)->(usize,Vec<f32>) {
        let live=LIVE.load(Relaxed);
        assert_eq!(std::hint::black_box(x).len(),n);
        (live,vec![0.;n])
    }
}
fn main() {
    let host=((),());
    for n in std::env::args().skip(1).map(|s|s.parse::<usize>().unwrap()) {
        let before=LIVE.load(Relaxed);
        let prior={ ${prior} state_only!(host,n) };
        assert_eq!(before,LIVE.load(Relaxed));
        let current={ ${issued} state_only!(host,n) };
        assert_eq!(before,LIVE.load(Relaxed));
        assert_eq!(prior-current,n*size_of::<f32>());
        assert_eq!(current-before,n*size_of::<f32>());
    }
}`);
  execFileSync('rustc',['--edition=2021','-Dwarnings','-O',input,'-o',output]);
  execFileSync(output,['0','1',String(ports.length),String(source.length)]);
}finally{rmSync(work,{recursive:true,force:true});}
console.log('Verified joint grants and passive vector release at the next producer.');

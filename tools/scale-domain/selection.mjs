// An order-independent win must hold on both measured traversals of
// exactly the requested shape. Keep incomparable alternatives explicit.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {read,graph,sources} from '../headers/verify.mjs';
import {seal} from '../graph-cost/protocol.mjs';

const artifacts=['tools/scale-domain/selection.mjs','tools/scale-domain/widths.mjs',
  'tools/column-domain/resolve.mjs','prism/obligations/resolution.mjs',
  'tools/coefficient-grant/rows.mjs','tools/scaled/rows.mjs'];
const axes=['forward','reverse'].map(clock=>({workload:'traversal',clock}));
const evaluate=compileGate({isolated:axes});
export function eligible(clocks){
  assert.equal(clocks.length,2);
  for(const xs of clocks)assert.equal(xs.length,axes.length);
  return clocks.map((candidate,i)=>evaluate({isolated:axes.map((axis,j)=>({
    ...axis,control:clocks[1-i][j],candidate:candidate[j],pairs:1
  }))}));
}
export function select(reference,execution){
  const {modules,records}=execution;
  assert.deepEqual(modules,reference.modules.map(p=>p.module));
  assert.equal(new Set(modules).size,modules.length);
  assert.equal(records.length,reference.records.length);
  const cells=new Map(),summary={};
  for(const [i,{leaf,groups}] of records.entries()){
    const {suffix,width,rows,widths,digest,leaf:expected}=reference.records[i];
    assert.equal(leaf,expected);
    assert.equal(groups.length,widths.length);
    assert.equal(groups[0].digest,digest);
    for(const [j,record] of groups.entries()){
      const key=identity({leaf,suffix,width,rows,columns:j+1});
      assert(!cells.has(key));
      assert.match(record.digest,/^[0-9a-f]{64}$/);
      const decisions=eligible(record.clocks);
      const choices=modules.filter((m,k)=>decisions[k].eligible);
      assert(choices.length<=1);
      cells.set(key,{choices,proof:identity({decisions,record})});
      const cell=(summary[suffix]??={control:0,candidate:0,unresolved:0});
      if(!choices.length)cell.unresolved++;
      else if(choices[0]===modules[0])cell.control++;
      else cell.candidate++;
    }
  }
  return {summary,domain:cells.size,key:identity([...cells]),cells};
}
export async function evidence(dir,action){
  const reference=read(dir,'rows');
  const input=graph([
    ['authorization',[],[read(dir,'protocol'),sources(artifacts)]],
    ['operands',['authorization'],[reference,read(dir,'program')]],
    ['columns',['operands'],reference.records.map(r=>({leaf:r.leaf,widths:r.widths}))],
    ['comparison',['columns'],{axes,modules:reference.modules.map(r=>r.module)}]
  ]);
  const authority=await seal(dir,'width-plan',input,action==='commit');
  if(action==='commit')return authority;
  const sample=read(dir,'widths');
  const {summary,key,domain}=select(reference,sample);
  const receipt=await seal(dir,'width-evidence',graph([
    ['scope',[],authority],
    ['paired',['scope'],sample],
    ['prices',['paired'],{summary,key,domain}],
    ['independent',['scope'],read(dir,'equivalence')],
    ['review',['prices','independent'],read(dir,'decision')]
  ]),action==='issue');
  return {receipt,summary,key,domain};
}
if(import.meta.main)console.log(JSON.stringify(await evidence(...process.argv.slice(2))));

// Split a bound expression at its unknown selection axes. A physical
// operand is unconditional if at least one live use reads it in full.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';

export function uses(program,weights){
  const nodes=new Map(program.plan.map(n=>[n.key,n]));
  return program.ports.flatMap(p=>{
    const w=weights.get(p.role);
    assert(w&&p.uses.length);
    return p.uses.map(({key})=>{
      const n=nodes.get(key);
      assert(n&&n.sources.includes(p.key));
      const indexed=n.select!=null&&p.axes.includes(n.select.from);
      return {address:w.address,expression:program.definition,port:p.key,consumer:key,
        selection:indexed?n.select.indices:null};
    });
  });
}

export function demand(operands,uses,shards,excluded){
  const groups=new Map(),files=new Map();
  for(const {sha256,bytes,kappa} of shards){
    assert(!files.has(sha256));
    files.set(sha256,{kappa,bytes,spans:[]});
  }
  for(const use of uses){
    assert(use.selection===null||typeof use.selection==='string'&&use.selection);
    const readers=groups.get(use.address)??[];
    readers.push(use);
    groups.set(use.address,readers);
  }
  const sets={required:[],conditional:[],deferred:[]};
  const bound=new Set();
  for(const w of operands){
    const {source,offset,bytes,address}=w;
    assert.equal(address,identity({sha256:source,offset,bytes}));
    const file=files.get(source);
    assert(file&&Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(bytes)&&bytes>0&&
      Number.isSafeInteger(offset+bytes)&&offset+bytes<=file.bytes);
    const readers=groups.get(address);
    assert.equal(!readers,excluded.has(w.name));
    if(bound.has(address))continue;
    bound.add(address);
    const kind=!readers?'deferred':readers.some(r=>r.selection===null)?'required':'conditional';
    sets[kind].push([address,bytes]);
    file.spans.push({start:offset,end:offset+bytes,kind});
  }
  for(const address of groups.keys())assert(bound.has(address));
  const parts=[];
  for(const {kappa,bytes,spans} of files.values()){
    const ranges=[];
    let last=0;
    for(const {start,end,kind} of spans.sort((a,b)=>a.start-b.start)){
      assert(start>=last,'Ambiguous physical ownership');
      last=end;
      if(kind!=='required')continue;
      if(ranges.at(-1)?.[1]===start)ranges.at(-1)[1]=end;
      else ranges.push([start,end]);
    }
    parts.push({kappa,bytes,ranges});
  }
  const counts=Object.fromEntries(Object.entries(sets).map(([key,items])=>[key,
    {count:items.length,bytes:items.reduce((sum,x)=>sum+x[1],0),members:identity(items)}]));
  return {operands:identity(operands),dependencies:identity(uses),counts,parts};
}

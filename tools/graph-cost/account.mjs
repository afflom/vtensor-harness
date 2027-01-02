import assert from 'node:assert/strict';
import {elapsed} from '../../prism/obligations/elapsed.mjs';
import {fields} from './lower.mjs';

// The two trees are different observation scopes. Within a graph, dispatch
// and the outer join are siblings. A gather is inside the dispatch.
const scope=elapsed({graph:{dispatch:{gather:{}},join:{}}});
const operation=elapsed({dispatch:{gather:{}},join:{}});
export const programs=[scope,operation].map(x=>x.plan.key);
const natural=x=>Number.isSafeInteger(x)&&x>=0;
function decode(v){
  assert.match(v,/^(0|[1-9][0-9]*)$/);
  const value=Number(v);
  assert(natural(value));
  return value;
}
function sum(rows,key){
  const total=rows.reduce((s,r)=>s+r[key],0);
  assert(natural(total),key);
  return total;
}
export function graphs(events){
  const graphs=[];
  let rows=[];
  for(const event of events){
    const [tag,...args]=event;
    if(tag==='PRISM_END'){
      assert.equal(args.length,4);
      const [nodes,visited,graph,bytes]=args.map(decode);
      assert(nodes>=visited&&bytes>0);
      assert.equal(sum(rows,'calls')+sum(rows,'absorbed'),visited);
      const parts=scope.partition({graph,dispatch:sum(rows,'dispatch'),gather:sum(rows,'gather'),join:sum(rows,'join')});
      graphs.push({graph,bytes,nodes,visited,other:parts.graph,rows});
      rows=[];
      continue;
    }
    assert.equal(tag,'PRISM_COST');
    const [name,codec,...values]=args;
    assert.match(name,/^[A-Z0-9_]+$/);
    const dense=name==='MUL_MAT',selected=name==='MUL_MAT_ID';
    if(dense)assert.match(codec,/^[a-zA-Z0-9_]+$/);
    else assert.equal(codec,'-');
    assert(!rows.some(r=>r.name===name&&r.codec===codec));
    assert.equal(values.length,fields.length);
    const r=Object.fromEntries(fields.map((key,i)=>[key,decode(values[i])]));
    assert(r.calls>0&&r.gather<=r.dispatch);
    assert.equal(r.products>0,dense||selected);
    assert.equal(r.coefficients>0,dense);
    assert(r.products>=r.coefficients);
    if(!r.gathers)assert.equal(r.gather,0);
    if(r.gathers)assert(selected||name==='GET_ROWS');
    rows.push({name,codec,...r});
  }
  assert(!rows.length&&graphs.length,'Incomplete graph evidence');
  return graphs;
}

export function partition(records){
  assert(records.length);
  const all=records.flatMap(r=>r.rows);
  const groups=Map.groupBy(all,r=>r.codec==='-'?r.name:r.name+'/'+r.codec);
  const clocks=[];
  for(const [name,group] of groups){
    const r=Object.fromEntries(fields.map(k=>[k,sum(group,k)]));
    const {dispatch,gather,join}=r;
    const parts=operation.partition({dispatch,gather,join});
    clocks.push({name,...r,...parts});
  }
  const total=sum(records,'graph'),other=sum(records,'other');
  assert.equal(other+sum(clocks,'dispatch')+sum(clocks,'gather')+sum(clocks,'join'),total);
  const selected=clocks.find(r=>r.name==='MUL_MAT_ID');
  assert(selected?.gathers>0);
  const dense=clocks.filter(r=>r.name.startsWith('MUL_MAT/'));
  assert(dense.length);
  return {graphs:records.length,total,other,dispatch:sum(clocks,'dispatch'),
    join:sum(clocks,'join'),gather:sum(clocks,'gather'),
    routed:selected.products,dense:sum(dense,'products'),
    denseCoefficients:sum(dense,'coefficients'),clocks};
}

// The prefix is established by the cumulative routed work observed by the
// consumer. Console message delivery and host timestamps are independent.
export function account({row,events,first}){
  const all=graphs(events);
  assert(all.every(g=>g.bytes===all[0].bytes));
  const cost=partition(all);
  assert.equal(cost.routed,row.counters.routeMacs);
  assert(cost.total<=Math.ceil(row.elapsedMs*1000));
  const boundaries=[];
  let consumed=0;
  for(const [index,g] of all.entries()){
    consumed+=sum(g.rows.filter(r=>r.name==='MUL_MAT_ID'),'products');
    if(consumed===first)boundaries.push(index+1);
  }
  if(row.task==='prefill'){
    assert.equal(first,undefined);
    return {prefill:cost};
  }
  assert.equal(row.task,'stream');
  assert(natural(first)&&first>0&&first<cost.routed);
  assert.equal(boundaries.length,1,'Ambiguous first-content boundary');
  const [cut]=boundaries;
  const before=partition(all.slice(0,cut)),after=partition(all.slice(cut));
  assert.equal(before.routed,first);
  assert.equal(before.total+after.total,cost.total);
  return {before,after};
}

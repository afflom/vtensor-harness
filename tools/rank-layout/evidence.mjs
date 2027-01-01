import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {support} from '../../prism/obligations/support.mjs';
import {evaluator} from '../../prism/obligations/evaluate.mjs';
import {coordinates} from '../interleave/lower.mjs';
import {layout} from '../grid-index/lower.mjs';
import prior from '../../prism/residual/rows.json' with {type:'json'};

export function linked(rows,proof){
  const {providers,observations}=rows;
  assert.equal(providers.length,2);
  const sites=providers.map(({record,module,stats},i)=>{
    assert.deepEqual(stats,prior.providers[0].stats);
    assert.equal(record.module,module);
    assert.match(record.probe,/^[a-f0-9]{64}$/);
    assert.notEqual(module,record.probe);
    const {wat,index}=record;
    const headers=wat.match(/^  \(func .+$/gm);
    assert.equal(headers.length,1);
    assert(headers[0].startsWith('  (func $prism_rank_row (;'+index+';) '));
    const ops=wat.trim().split('\n').map(line=>line.trim().split(/\s+/));
    const count=key=>ops.filter(([op])=>op===key).length;
    const shuffles=ops.filter(([op])=>op==='i8x16.shuffle').map(([, ...operands])=>operands.map(Number));
    const {bytes,reads}=proof.layout;
    const order=(a,b)=>a[0]-b[0];
    assert.deepEqual(shuffles.toSorted(order),i?[bytes]:reads.toSorted(order));
    assert.equal(count('i32x4.dot_i16x8_s'),1);
    assert.equal(count('i8x16.swizzle'),reads.length);
    for(const half of ['low','high'])assert.equal(count('i16x8.extmul_'+half+'_i8x16_s'),reads.length);
    const start=ops.findIndex(([op])=>op==='i8x16.swizzle');
    const dot=ops.findIndex(([op])=>op==='i32x4.dot_i16x8_s');
    assert(start<dot);
    if(i){
      assert(ops.findIndex(([op])=>op==='i8x16.shuffle')<start);
      assert.equal(count('v128.xor'),3);
      assert.deepEqual(ops.filter(([op])=>op==='i16x8.shr_u'||op==='i16x8.shl').map(([op])=>op).sort(),
        ['i16x8.shl','i16x8.shr_u']);
    }
    return {body:identity(wat),module,loads:count('v128.load'),stores:count('v128.store'),
      shuffles:shuffles.length,swizzles:count('i8x16.swizzle'),dots:count('i32x4.dot_i16x8_s')};
  });
  const fixture=({suffix,width,rows,leaf,columns,digest})=>({suffix,width,rows,leaf,columns,digest});
  assert.deepEqual(observations.map(fixture),prior.observations.map(fixture));
  const summary={};
  for(const key of ['publish','borrow']){
    const positions=observations.map(item=>{
      const times=item[key];
      assert.equal(times.length,providers.length);
      const means=times.map(pair=>{
        assert(pair.length===2&&pair.every(x=>Number.isFinite(x)&&x>0));
        return (pair[0]+pair[1])/pair.length;
      });
      return {columns:item.columns,control:means[0],candidate:means[1]};
    });
    const report=xs=>({cases:xs.length,wins:xs.filter(r=>r.candidate<r.control).length});
    summary[key]={all:report(positions),single:report(positions.filter(p=>p.columns===1))};
  }
  return {sites,summary};
}

// Project the actual rank traffic onto the two permutation supports. One
// rank calibration performs both publication and borrowing. Its output
// never grants a persistent view. Keep its charges out of served demand.
export function work(proof,row){
  const {demand:{tiles,pricedProducts}}=row;
  const {lanes,layout:{reads}}=proof;
  const {publish,borrow}=tiles;
  const graph=support({
    inputs:{published:'lanes',applied:'lanes',reused:'lanes',size:'extent',parts:'extent'},
    operators:{
      sum:{args:['lanes','lanes'],result:'lanes',pure:true},
      divide:{args:['lanes','extent'],result:'groups',pure:true},
      multiply:{args:['groups','extent'],result:'permutations',pure:true}
    },
    expressions:{total:['sum','applied','reused'],calls:['divide','total','size'],
      before:['multiply','calls','parts'],prepared:['divide','published','size']},
    roots:['before','prepared','total']
  });
  const run=evaluator(graph,{sum:(a,b)=>a+b,divide:(a,b)=>a/b,multiply:(a,b)=>a*b});
  function cost(published,applied,reused){
    assert(applied>=published);
    for(const x of [published,applied,reused])assert(Number.isSafeInteger(x)&&x>=0&&x%lanes===0);
    const values=run(published,applied,reused,lanes,reads.length);
    assert(values.every(Number.isSafeInteger));
    const [activationShuffles,publicationGroups,products]=values;
    return {products,activationShuffles,publicationGroups};
  }
  const measured=Object.entries(tiles).filter(([k])=>k.endsWith('_calibration')).map(([,r])=>r);
  const sum=k=>measured.reduce((a,t)=>a+t[k],0);
  assert.equal(sum('products'),pricedProducts);
  return {relation:graph.key,publication:publish.products,borrow:borrow.products,
    served:cost(publish.coefficients,publish.products,borrow.products),
    calibration:cost(sum('coefficients'),pricedProducts,pricedProducts)};
}

export function domain(coefficients,differential){
  const {grid,banks,code,sign}=layout();
  assert.equal(coefficients,banks*code*sign*grid*sign);
  // The existing ABI trial visits both formats for each possible byte seed.
  const columns=coordinates().bytes+1;
  const formats=new Set(prior.observations.map(r=>r.suffix));
  assert.equal(differential,formats.size*code*(columns+1+(columns-1)+columns));
  return {coefficients,differential};
}

// Only compare schedules sharing one input, width, tile shape and phase.
// This descriptive comparison has no authority to override request clocks.
export function alternatives(record,binding,rows,proof){
  assert.deepEqual(record.binding,binding);
  assert.match(record.module,/^[a-f0-9]{64}$/);
  const {placement}=binding;
  const {width,heights}=placement;
  const {groups,layout:{bytes}}=proof;
  assert.equal(record.rankBytes,groups*(bytes.length+Uint8Array.BYTES_PER_ELEMENT)+Float32Array.BYTES_PER_ELEMENT);
  const expected=rows.observations.filter(r=>r.columns<=width);
  const names=Object.keys(binding.sources);
  assert.deepEqual(names,['original','weight','activation']);
  assert.equal(record.observations.length,expected.length);
  const byPhase={};
  let scores=0;
  for(const [i,sample] of record.observations.entries()){
    const {leaf,columns,digest,rows:n}=expected[i];
    assert.deepEqual([sample.leaf,sample.count,sample.digest,sample.height],[leaf,columns,digest,heights[columns-1]]);
    scores+=columns*n;
    assert.deepEqual(Object.keys(sample.results),names);
    for(const phase of ['publish','borrow']){
      const times=names.map(k=>{
        const pair=sample.results[k][phase];
        assert(pair.length===2&&pair.every(x=>Number.isFinite(x)&&x>0));
        return (pair[0]+pair[1])/pair.length;
      });
      const winners=names.filter((_,j)=>times[j]===Math.min(...times));
      const result=byPhase[phase]??={};
      const label=columns===1?'single':'multiple';
      const counts=result[label]??=Object.fromEntries([...names,'tied'].map(k=>[k,0]));
      counts[winners.length===1?winners[0]:'tied']++;
    }
  }
  return {byPhase,scores};
}

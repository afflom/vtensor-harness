// Resolve the address projection of a demand separately from its value.
// A free activation can change a product but cannot change its weight
// address. An unresolved guard, index or selection can change the address.
import assert from 'node:assert/strict';

export function operandContract(spec) {
  assert.deepEqual(spec.free,['activation'],'unbound address dependency');
  assert.deepEqual(spec.effects,['reserve','receive','verify','publish'],'unverified ownership transition');
  assert.deepEqual(spec.residency,['maximizeCoveredPages','minimizeTransfers','ascendingOrigin'],
    'no certified interval solver for this objective');
  assert.deepEqual({...spec,free:null,effects:null,residency:null},{
    free:null,effects:null,residency:null,identity:'verifiedPage',access:'immutable',until:'displacement'
  },'unsupported physical contract');
  return new Set(spec.free);
}

export function cover(spans,page) {
  assert.ok(Number.isSafeInteger(page)&&page>0,'invalid page size');
  const intervals=spans.map(([start,bytes])=>{
    assert.ok(start>=0&&bytes>0&&[start,bytes,start+bytes].every(Number.isSafeInteger),'invalid span');
    return [Math.floor(start/page),Math.ceil((start+bytes)/page)];
  });
  const result=[];
  for(const [a,b] of intervals.sort(([a],[b])=>a-b)) {
    const prev=result.at(-1);
    if(prev&&a<=prev[1])prev[1]=Math.max(prev[1],b);
    else result.push([a,b]);
  }
  return result;
}

// Compile the Pareto frontier for *all* grants. The largest k maximal
// intervals cover at least as many pages as any k file reads confined to
// the union. Intersecting that concatenation with [0,capacity) gives the
// least number of reads at maximal coverage. Only the last one can split.
export function placement(spec,needs,roles,slots,operands,page) {
  const free=operandContract(spec);
  const coefficients=new Set(),whole=new Set();
  for(const row of slots) {
    assert.equal(row.length,roles.length,'unbound role');
    for(const [j,id] of row.entries()) {
      assert.ok(Number.isSafeInteger(id)&&id>=0&&id<=operands.length,'invalid reference');
      if(!id)continue;
      const uses=needs.get(roles[j]);
      assert.ok(uses?.length,'no operand dependency');
      for(const deps of uses) {
        if([...deps].some(dep=>!free.has(dep)))continue;
        const [,,,,,count,pitch]=operands[id-1];
        assert.ok(count===1&&pitch===0,'unresolved family');
        whole.add(id-1);
        if(deps.size)coefficients.add(id-1);
      }
    }
  }
  const pages=set=>cover([...set].map(i=>operands[i]),page);
  const union=pages(whole);
  const ranges=pages(coefficients).map(([a,b])=>[a,b-a])
    .sort(([a,n],[b,m])=>m-n||a-b);
  const count=ranges.reduce((n,[,len])=>n+len,0);
  const source=[
    'const OPERAND_PAGES:usize='+count+';',
    '#[cfg(target_os="linux")] static PROJECTION_EXTENTS:&[(usize,usize)]=&['+
      ranges.map(([a,n])=>'('+a+','+n+')').join(',')+'];',''
  ].join('\n');
  return {ranges,union,source};
}

// Fit T = p * restore - j * saving, where j is the number of eliminated
// single transfers. The two sample classes are disjoint. Both prices
// have the same positive determinant, so comparing numerators suffices.
// Unknown evidence is not a zero-tick estimate.
export function meter(m) {
  const {rows,duration,...policy}=m;
  assert.deepEqual(policy,{scope:'active',basis:['restorePerPage','savedPerJoin'],
    bounds:['nonnegative','restorePerPage']},'unsupported observation scope');
  const scalar=(x,allowed)=>{
    assert.ok(allowed.has(x),'invalid physical dimension');
    return x;
  };
  assert.equal(duration.length,3);
  const [op,...times]=duration;
  assert.equal(op,'add');
  assert.deepEqual(times.toSorted(),['exposed','io'],'incomplete or duplicate time');
  const fields=new Map([['singles','singles'],['zero','0u128'],['singleTicks','single_ticks'],
    ['pages','pages'],['runs','runs'],['groupTicks','group_ticks']]);
  // Check coverage and orient the determinant. Only the aggregate where
  // every extent is one page can have a structurally zero join count.
  assert.equal(rows.length,2);
  const [one,many]=rows.toSorted((a,b)=>Number(b[1]==='zero')-Number(a[1]==='zero'));
  assert.deepEqual(one,['singles','zero','singleTicks'],'incomplete single evidence');
  assert.deepEqual(many,['pages',['difference','pages','runs'],'groupTicks'],'invalid grouped evidence');
  function value(term) {
    if(typeof term==='string')return fields.get(scalar(term,fields));
    const [op,a,b]=term;
    assert.equal(op,'difference');
    return '('+value(a)+'-'+value(b)+')';
  }
  const [p,j,t]=one.map(value),[q,k,u]=many.map(value);
  const mul=(a,b)=>a==='0u128'||b==='0u128'?'0u128':'('+a+').checked_mul('+b+').expect("price exceeds domain")';
  const det=(a,b,c,d)=>{
    const positive=mul(a,d),negative=mul(b,c);
    return negative==='0u128'?positive:positive+'.saturating_sub('+negative+')';
  };
  return [
    '#[inline] fn duration(io:u64,exposed:u64)->u128{'+times.map(t=>'u128::from('+t+')').join('+')+'}',
    '#[inline] fn prices(singles:u128,single_ticks:u128,runs:u128,pages:u128,group_ticks:u128)->Option<(u128,u128)>{',
    'if '+det(p,j,q,k)+'==0{return None;}',
    'let restore='+det(t,j,u,k)+';',
    'let saving='+det(t,p,u,q)+';',
    'Some((restore,saving.min(restore)))','}'
  ].join('\n');
}

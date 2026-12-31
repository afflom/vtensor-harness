// Check a simulation witness independently of the partition refinement.
// A surviving equivalent state pair or column is an incomplete quotient.
import assert from 'node:assert/strict';

export function verifyQuotient(original,proof){
  const {machine,state,symbol}=proof;
  assert.equal(machine.initial,state[original.initial]);
  function onto(map,source,target){
    assert.equal(map.length,source.length);
    assert.deepEqual(new Set(map),new Set(target.keys()));
  }
  onto(state,original.table,machine.table);
  onto(symbol,original.table[original.initial].row,machine.table[machine.initial].row);
  for(const [s,before] of original.table.entries()){
    const after=machine.table[state[s]];
    assert.equal(before.finish,after.finish);
    assert.equal(before.row.length,symbol.length);
    for(const [index,[action,dest]] of before.row.entries()){
      const [observed,next]=after.row[symbol[index]];
      assert.equal(observed,action);
      assert.equal(next,dest===null?null:state[dest]);
    }
  }
  // Merge both sets of cut points. Neither view may skip a class change.
  let left=0,right=0;
  const a=original.intervals,b=machine.intervals;
  assert.equal(a[0][0],0);assert.equal(b[0][0],0);
  while(left<a.length&&right<b.length){
    assert.equal(symbol[a[left][1]],b[right][1]);
    const x=a[left+1]?.[0]??Infinity,y=b[right+1]?.[0]??Infinity;
    assert.ok(x>a[left][0]&&y>b[right][0]);
    if(x<=y)left++;
    if(y<=x)right++;
  }
  assert.equal(left,a.length);assert.equal(right,b.length);
  const reachable=new Set([machine.initial]);
  for(const from of reachable)for(const [,to] of machine.table[from].row)
    if(to!==null)reachable.add(to);
  assert.equal(reachable.size,machine.table.length);
  const rows=machine.table,width=rows[machine.initial].row.length;
  const distinct=new Set();
  const pair=(a,b)=>a<b?a+','+b:b+','+a;
  let prior;
  do{
    prior=distinct.size;
    for(const [i,a] of rows.entries()){
      assert.equal(a.row.length,width);
      for(let j=0;j<i;j++){
        const b=rows[j];
        if(a.finish!==b.finish||a.row.some(([action,dest],k)=>{
          const [other,next]=b.row[k];
          return action!==other||(dest===null)!==(next===null)||
            (dest!==null&&next!==null&&distinct.has(pair(dest,next)));
        }))distinct.add(pair(i,j));
      }
    }
  }while(distinct.size!==prior);
  assert.equal(distinct.size,rows.length*(rows.length-1)/2,'equivalent states');
  for(let i=0;i<width;i++)for(let j=0;j<i;j++){
    assert.ok(rows.some(({row})=>row[i][0]!==row[j][0]||row[i][1]!==row[j][1]),
      'equivalent symbols');
  }
}

export function challenge(original,proof){
  verifyQuotient(original,proof);
  const {table}=proof.machine;
  let refused=0;
  function reject(edit){
    const copy=structuredClone(proof);
    edit(copy);
    assert.throws(()=>verifyQuotient(original,copy),assert.AssertionError);
    refused++;
  }
  for(const [i,{row,finish}] of table.entries()){
    reject(p=>p.machine.table[i].finish=!finish);
    for(const [j,[mark,dest]] of row.entries()){
      reject(p=>p.machine.table[i].row[j][0]=mark===null?'end':null);
      reject(p=>p.machine.table[i].row[j][1]=dest===null?p.machine.initial:null);
    }
  }
  if(table[0].row.length>1)reject(p=>p.machine.intervals[0][1]=(p.machine.intervals[0][1]+1)%table[0].row.length);
  return refused;
}

// Independent algebraic reader. Interpret each low word of carrying_mul
// as a*b+carry-B*high, treating every high word as an independent symbol.
// All such symbols must cancel when reassembling the requested product.
// This checks the carry links as well as the attribution of both owners.
import assert from 'node:assert/strict';

const atom=name=>[[1n,[name]]];
const radix=atom('B');
const mul=(x,y)=>x.flatMap(([m,a])=>y.map(([n,b])=>[m*n,[...a,...b].sort()]));
const plus=(x,y)=>[...x,...y];
const neg=x=>x.map(([k,m])=>[-k,m]);
function equal(x,y){
  const coefficients=new Map();
  for(const [k,m] of plus(x,neg(y))){
    const key=JSON.stringify(m);
    coefficients.set(key,(coefficients.get(key)??0n)+k);
  }
  assert.ok([...coefficients.values()].every(n=>n===0n),'invalid cross product or carry');
}
function wanted(x,y){
  return [
    [1n,[x+'cost',x+'uses',x+'count',y+'age',y+'backing'].sort()],
    [1n,[x+'cost',x+'uses',x+'count',y+'age',y+'bytes',y+'count'].sort()]
  ];
}
export function verifyRate({nodes,root}){
  const values=new Map();
  for(const row of ['a','b']){
    const item=['payloadRef',row],group=['family',row];
    for(const [name,path] of Object.entries({
      cost:['widecost',['cost',item]],uses:['widefrequency',['uses',item]],
      bytes:['widebytes',['stored',item]],backing:['widebytes',['backing',group]],
      count:['widebytes',['length',['members',group]]],
      age:['widespan',['interval',['distance','epoch',['last',item]]]]
    }))values.set(JSON.stringify(path),atom(row+name));
  }
  function read(expr){
    const value=values.get(typeof expr==='string'?expr:JSON.stringify(expr));
    if(value)return value;
    assert.ok(Array.isArray(expr),'unproven input');
    const [op,...args]=expr;
    if(op==='nothing'&&!args.length)return [];
    if(op==='limbs'&&args.length===3)
      return args.reduce((total,arg)=>plus(mul(radix,total),read(arg)),[]);
    assert.ok(['sum','factor'].includes(op)&&args.length===2,'unrecognized arithmetic');
    return (op==='sum'?plus:mul)(...args.map(read));
  }
  const trail=[],seen=new Set();
  for(let key=nodes[root].prior;key!==null;key=nodes[key].prior){
    assert.ok(!seen.has(key));
    seen.add(key);
    trail.push(nodes[key]);
  }
  assert.equal(trail.length+1,Object.keys(nodes).length);
  for(const {value,outputs} of trail.reverse()){
    for(const out of outputs)assert.ok(!values.has(out));
    if(value[0]==='times'){
      assert.equal(value.length,4);
      assert.equal(outputs.length,2);
      const [,a,b,c]=value,high=atom('quotient.'+outputs[1]);
      values.set(outputs[0],plus(plus(mul(read(a),read(b)),read(c)),neg(mul(radix,high))));
      values.set(outputs[1],high);
    }else{
      assert.equal(outputs.length,1);
      values.set(outputs[0],read(value));
    }
  }
  const result=nodes[root].observe;
  const x=result[1][1][1],y=result[1][1][2][1];
  assert.deepEqual(result,['then',['then',['compareWide',x,['refWide',y]],
    ['compareWord',['last',['payloadRef','a']],['refWord',['last',['payloadRef','b']]]]],
    ['compareWord',['sequence','a'],['refWord',['sequence','b']]]]);
  equal(read(x),wanted('a','b'));
  equal(read(y),wanted('b','a'));
}

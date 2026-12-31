// Compile a quotient order into an integer circuit. Arithmetic precision
// follows the factored domain. A factor is one unsigned double word.
// Products are represented as little-endian limbs until tuple comparison.
import assert from 'node:assert/strict';

function circuit(){
  let prior=null;
  const nodes={};
  function add(key,node){
    assert.ok(!Object.hasOwn(nodes,key));
    nodes[key]={prior,...node};
    prior=key;
  }
  function assign(key,value){
    add(key,{value,outputs:[key]});
    return key;
  }
  function finish(observe){
    add('result',{observe});
    return {root:prior,nodes};
  }
  function multiply(label,factors){
    assert.ok(factors.length);
    let limbs=[factors[0]];
    for(const [j,factor] of factors.slice(1).entries()){
      let carry=['nothing'];
      const product=[];
      for(const [i,limb] of limbs.entries()){
        const id=label+'_'+j+'_'+i,outputs=[id+'_low',id+'_high'];
        add(id,{outputs,value:['times',limb,factor,carry]});
        product.push(outputs[0]);
        carry=outputs[1];
      }
      limbs=[...product,carry];
    }
    return ['limbs',...limbs.reverse()];
  }
  return {assign,multiply,finish};
}


// Verify a factored quotient over nonnegative measurements before lowering.
// The endpoint of every sum or product is attained at the upper corner.
// Denominators must be strictly positive even for a zero-cost observation.
function bounds({terms,numerator,denominator,ties}){
  const word=(1n<<64n)-1n,limb=(1n<<128n)-1n;
  const known=new Map(),used=new Set();
  function combine(op,[x,a],[y,b]){
    const range=op==='factor'?[x*y,a*b]:[x+y,a+b];
    assert.ok(range[1]<=limb,'unrepresentable intermediate');
    return range;
  }
  function range(node){
    if(typeof node==='string'){
      assert.ok(known.has(node));
      used.add(node);
      return known.get(node);
    }
    const [op,...args]=node;
    if(op==='age'){
      assert.deepEqual(args,[['last']]);
      return [1n,word];
    }
    if(op==='sum'||op==='factor')return combine(op,...args.map(range));
    assert.ok(['cost','frequency','members','backing','bytes'].includes(op));
    return [op==='cost'?0n:1n,word];
  }
  for(const [name,node] of terms){
    assert.equal(typeof name,'string');
    known.set(name,range(node));
  }
  const factor=x=>x===null?[1n,1n]:range(x);
  numerator.forEach((n,i)=>{
    const d=factor(denominator[i]);
    assert.ok(d[0]>0n,'possibly zero denominator');
    combine('factor',factor(n),d);
  });
  assert.equal(used.size,known.size);
  assert.deepEqual(ties,['last','ordinal']);
}

export function comparison(order){
  bounds(order);
  const {terms,numerator,denominator,ties,...extra}=order;
  assert.deepEqual(extra,{});
  const graph=circuit();
  const fields={cost:'cost',frequency:'uses',bytes:'stored',last:'last'};
  function point(key,source){
    const data={};
    function expression(node){
      if(typeof node==='string'){
        assert.ok(Object.hasOwn(data,node),'unresolved factor '+node);
        return data[node];
      }
      const [op,...args]=node;
      if(Object.hasOwn(fields,op)){
        assert.equal(args.length,0);
        const operand=[fields[op],['payloadRef',source]];
        return op==='last'?operand:['wide'+op,operand];
      }
      if(op==='backing'||op==='members'){
        assert.equal(args.length,0);
        const family=['family',source];
        return ['widebytes',op==='backing'?['backing',family]:['length',['members',family]]];
      }
      if(op==='age'){
        assert.equal(args.length,1);
        return ['widespan',['interval',['distance','epoch',expression(args[0])]]];
      }
      assert.ok(['sum','factor'].includes(op)&&args.length===2);
      return [op,...args.map(expression)];
    }
    for(const [name,definition] of terms){
      assert.ok(!Object.hasOwn(data,name));
      data[name]=graph.assign(key+'_'+name,expression(definition));
    }
    return expression;
  }
  const left=point('l','a'),right=point('r','b');
  // Cross the two factored rates. A matched operand of each side
  // can share a limb whenever their product fits the declared domain.
  function cross(key,first,other){
    assert.ok(numerator.length===denominator.length&&numerator.length>1);
    const factors=numerator.map((field,i)=>{
      const lhs=field===null?null:first(field);
      const rhs=denominator[i]===null?null:other(denominator[i]);
      assert.ok(lhs||rhs);
      return lhs&&rhs?graph.assign(key+'_factor_'+i,['factor',lhs,rhs]):lhs??rhs;
    });
    return graph.assign(key,graph.multiply(key,factors));
  }
  const x=cross('x',left,right),y=cross('y',right,left);
  const tie=(source,k)=>k==='ordinal'?['sequence',source]:['last',['payloadRef',source]];
  let result=['compareWide',x,['refWide',y]];
  for(const field of ties){
    assert.ok(['last','ordinal'].includes(field));
    result=['then',result,['compareWord',tie('a',field),['refWord',tie('b',field)]]];
  }
  return graph.finish(result);
}


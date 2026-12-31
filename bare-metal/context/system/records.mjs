// Physical ABI of the Step provider. Keep read-only and moved operands
// distinct until a physical write consumes the product.
import assert from 'node:assert/strict';

function exact(value,keys){
  assert.deepEqual(Object.keys(value).sort(),keys.split(' ').sort());
}
function token(symbols,key){
  assert.ok(Object.hasOwn(symbols,key),'unsupported physical coordinate');
  return symbols[key];
}
const scalar={f16:'f16',f32:'f32'};
const dimensions={embeddingKernel:'EMBEDDING_KERNEL',kernel:'KERNEL',ngram:'EMBEDDING_NGRAM'};
function extent(expr){
  if(typeof expr==='string')return token(dimensions,expr);
  const [op,left,right]=expr;
  if(op==='past'){
    assert.equal(expr.length,2);
    return token(dimensions,left)+'-1';
  }
  assert.equal(op,'times');
  assert.equal(expr.length,3);
  return '('+extent(left)+')*'+token(dimensions,right);
}

export function guards(product,relations){
  assert.ok(Array.isArray(product.guards));
  return product.guards.map(check=>{
    exact(check,'grant operand dimension');
    const {grant,operand,dimension}=check;
    const role=token(relations.inputs,operand);
    assert.ok(token(relations.boundaries,grant).includes(role),'missing read permission');
    assert.match(grant,/^[A-Z][A-Z_0-9]*$/);
    const input=operand.replace(/[A-Z]/g,c=>'_'+c).toUpperCase();
    assert.match(input,/^[A-Z][A-Z_0-9]*$/);
    return 'assert_eq!(binding('+grant+',Some(i),INPUT_'+input+').n,'+
      token(dimensions,dimension)+');';
  }).join('');
}

// Each instruction consumes a typed capability. Order comes entirely from
// the producer graph. No textual comparison determines a shared effect.
export function lowerWrites(actions,effects,relations){
  return actions.map(({args,action})=>{
    const r=effects[action].realization;
    const {kind,target}=r;
    switch(kind){
      case 'predecessor':
        assert.deepEqual(r,{kind,target:'sequence'});
        assert.equal(args.length,0);
        return ''; // The enclosing path traversal supplies this coordinate.
      case 'window':
        exact(r,'kind target extent');
        assert.equal(args.length,1);
        return 'remember(&mut state.'+token({ple:'ple',history:'history'},target)+','+
          args[0]+','+extent(r.extent)+',remaining);';
      case 'rankUpdate':
        assert.deepEqual(r,{kind,target:'memory'});
        assert.equal(args.length,3);
        return 'restore_delta(f,state,'+args.join(',')+');';
      case 'orderedPair':{
        exact(r,'kind target boundary origin packing');
        const pos=token({position:'pos'},r.origin),boundary=token({kvWidth:'context::KV'},r.boundary);
        const packing=token({group:'COMPRESSION[i].max(1)'},r.packing);
        const dst=token({kv:'state.kv'},target);
        assert.equal(args.length,1);
        const [row]=args;
        return 'assert_eq!('+dst+'.count,'+pos+');let (k,v)='+row+'.split_at('+boundary+');'+
          dst+'.push('+packing+',k,v);';
      }
      case 'indexUpdate':
        exact(r,'kind target grant');
        assert.equal(target,'partial');
        assert.match(r.grant,/^[A-Z][A-Z_0-9]*$/);
        assert.ok(token(relations.boundaries,r.grant).length);
        assert.equal(args.length,1);
        return 'Layer(f,Some(i),'+r.grant+').visible('+args[0]+',None,state,pos,false,&[]);';
      default:assert.fail('unknown physical effect');
    }
  }).join('\n');
}

export function layout({products}){
  // The current physical sum uses a Boolean discriminator and an
  // independently present side sequence. Reject an unrepresentable carrier.
  const slots=new Map();
  for(const p of products){
    assert.ok(!slots.has(p.selector),'overlapping variant');
    slots.set(p.selector,p);
  }
  const side=slots.get('conditional'),positive=slots.get(true),negative=slots.get(false);
  assert.ok(slots.size===3&&side&&positive&&negative,'unsupported storage domain');
  assert.equal(side.columns.length,1);
  assert.ok(!side.branches.length&&!side.guards.length);
  return {side,variants:[positive,negative]};
}

function pack(column,operands){
  if(column.mode==='join')return '['+operands.join(', ')+'].concat()';
  assert.equal(operands.length,1);
  return operands[0]+(column.mode==='copy'?'.clone()':'');
}

// The old and new writers can compose only if inlining the new constructor
// at its unique producer reconstructs the authenticated prior source.
function projection(product,values){
  const {key,columns,selector}=product;
  let offset=0;
  const fields=columns.map(c=>{
    const start=offset;
    offset+=c.parts.length;
    return [c.field,pack(c,values.slice(start,offset))];
  });
  assert.equal(offset,values.length);
  const side=selector==='conditional';
  return {fields,side,slot:side?'conditioning':'stages',type:'Change::'+key};
}
export function writers(plan){
  return 'impl Step {\n'+plan.products.map(p=>{
    const types=p.columns.flatMap(({shape:[type],mode,parts})=>{
      const t=token(scalar,type);
      const abi=token({move:'Vec<'+t+'>',join:'&['+t+']',copy:'&Vec<'+t+'>'},mode);
      return parts.map(()=>abi);
    });
    const params=types.map((_,i)=>'p'+i);
    const {fields,side,slot,type}=projection(p,params);
    const value=side?fields[0][1]:type+'{'+fields.map(([k,v])=>k+':'+v).join(',')+'}';
    return '    fn record_'+p.key.toLowerCase()+'(&mut self,'+types.map((t,i)=>params[i]+':'+t).join(',')+
      '){self.'+slot+'.push('+value+');}';
  }).join('\n')+'\n}\n';
}

export function inlineWriters(plan,source){
  const pending=new Map(plan.products.map(p=>[p.key.toLowerCase(),p]));
  const expanded=source.replace(/^( +)([a-zA-Z_0-9.\[\]]+)\.record_(\w+)\(([^()]+)\);$/gm,
    (_,indent,owner,key,actual)=>{
      const p=pending.get(key);
      assert.ok(pending.delete(key),'unknown or repeated state producer');
      const args=actual.split(', ');
      const modes=p.columns.flatMap(c=>c.parts.map(()=>c.mode));
      assert.equal(args.length,modes.length);
      const values=args.map((arg,i)=>{
        assert.match(arg,modes[i]==='copy'?/^&\w+$/:/^\w+$/);
        return arg.replace(/^&/,'');
      });
      const {fields,side,slot,type}=projection(p,values);
      const payload=side?fields[0][1]:type+' {\n'+fields.map(([k,v])=>
        indent+'    '+(k===v?v:k+': '+v)+',\n').join('')+indent+'}';
      return indent+owner+'.'+slot+'.push('+payload+');';
    });
  assert.equal(pending.size,0,'missing state producer');
  return expanded;
}

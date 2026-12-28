// The grammar has one free lane and a bound, increasing reduction lane.
// Vector and scalar ports have separate ordinal namespaces. All arithmetic
// is binary64 except explicit round nodes, row loads and ordered sum32.
import {identity} from '../src/prism/intent.mjs';
const unary={round:'Math.fround',exp:'Math.exp',sqrt:'Math.sqrt',log1p:'Math.log1p',
  abs:'Math.abs',neg:'-',tanh:'Math.tanh',sign:'Math.sign'};
const binary={add:'+',sub:'-',mul:'*',div:'/'};
const fold=new Set(['sum32','sum64','max32']);
const positive=n=>Number.isSafeInteger(n)&&n>=0;
const check=ok=>{if(!ok)throw Error('Invalid row equation');};

export function lowerRow(expression){
  const nodes=[],intern=new Map(),vectors=new Set(),scalars=new Set();
  const views=new Map();
  function walk(term){
    if(typeof term==='number'){
      check(Number.isFinite(term)&&!Object.is(term,-0));
      term=['constant',term];
    }
    check(Array.isArray(term));
    const [op,...inputs]=term;
    check(typeof op==='string');
    const vector=['vector','halfVector','stridedVector','indexedVector','rowVector','gatherVector'].includes(op);
    const port=vector||op==='scalar';
    let data=null,args=[],lane=false;
    if(port||op==='constant'){
      check(inputs.length===1);
      data=inputs[0];
      if(port){
        check(positive(data));
        lane=vector;
        if(vector){
          check(!views.has(data)||views.get(data)===op);
          views.set(data,op);
        }
        (lane?vectors:scalars).add(data);
      }else check(Number.isFinite(data)&&!Object.is(data,-0));
    }else{
      const arity=op==='width'?0:Object.hasOwn(unary,op)||fold.has(op)?1:
        Object.hasOwn(binary,op)||op==='max'?2:null;
      check(inputs.length===arity);
      args=inputs.map(walk);
      lane=args.some(i=>nodes[i].lane);
      if(fold.has(op)){
        check(lane&&nodes[args[0]].rounded);
        lane=false;
      }
    }
    const key=JSON.stringify([op,data,args]);
    if(!intern.has(key)){
      const rounded=vector||op==='round'||op==='sum32'||op==='max32';
      const id=nodes.length;
      nodes.push({id,op,data,args,lane,rounded});
      intern.set(key,id);
    }
    return intern.get(key);
  }
  const mapped=Array.isArray(expression)&&expression[0]==='mapRows';
  if(mapped)check(expression.length===2);
  const result=walk(mapped?expression[1]:expression);
  for(const group of [vectors,scalars])for(const port of group)check(port<group.size);
  check(nodes[result].rounded);
  const definition=identity({domain:'ordered binary32 row / binary64 expressions',nodes,result,
    ...(mapped?{outer:'independent rows / ordered lane reduction'}:{})});
  const output=nodes[result].lane;
  const names=(set,prefix)=>Array.from({length:set.size},(_,i)=>prefix+i);
  const variable=new Set(nodes.filter(x=>x.op==='stridedVector'||x.op==='indexedVector'||x.op==='gatherVector').map(x=>x.data));
  const signature=[...(vectors.size||nodes.some(node=>node.op==='width')?['n']:[]),...names(vectors,'x').flatMap((x,i)=>variable.has(i)?[x,'o'+i,'p'+i]:[x,'o'+i]),
    ...names(scalars,'s'),...(output?['y','offset']:[])];
  // Determine which lane expressions are demanded by each reduction or
  // output pass. Scalar results are computed once outside the inner loops.
  const passes=new Set(),users=new Map();
  for(const node of nodes){
    if(!fold.has(node.op)&&!(output&&node.id===result))continue;
    const demand=new Set();
    function require(i){
      if(!nodes[i].lane||demand.has(i))return;
      for(const j of nodes[i].args)require(j);
      demand.add(i);
      if(!users.has(i))users.set(i,[]);
      users.get(i).push(node.id);
    }
    require(node.lane?result:node.args[0]);
    passes.add(node.id);
  }
  // A common rounded lane can live in the destination until its last
  // read. No alias with the predecessor or new workspace is needed.
  const common=output?[...users].filter(([id,uses])=>nodes[id].rounded&&
    nodes[id].op!=='vector'&&uses.length>1):[];
  const scratch=new Map();
  // A later common descendant subsumes its own inputs on that path.
  for(const [id,uses] of common.reverse()){
    const start=uses[0],end=uses.at(-1);
    if([...scratch.values()].every(s=>s.end<=start||end<=s.start))
      scratch.set(id,{start,end});
  }
  const v=i=>'v'+i;
  function emit({op,data,args}){
    const [a,b]=args.map(v);
    if(op==='rowVector')return 'x'+data+'[j]===null?0:x'+data+'[j][o'+data+']';
    if(op==='gatherVector')return 'x'+data+'[o'+data+'+p'+data+'[j]]';
    if(op==='vector')return 'x'+data+'[o'+data+'+j]';
    if(op==='stridedVector')return 'x'+data+'[o'+data+'+j*p'+data+']';
    if(op==='indexedVector')return 'x'+data+'[o'+data+'+p'+data+'(j)]';
    if(op==='halfVector')return 'decodeHalf(x'+data+'[o'+data+'+j])';
    if(op==='scalar')return 's'+data;
    if(op==='width')return 'n';
    if(op==='constant')return String(data);
    if(op==='max')return 'Math.max('+a+','+b+')';
    if(Object.hasOwn(unary,op))return unary[op]+'('+a+')';
    if(Object.hasOwn(binary,op))return a+binary[op]+b;
    throw Error('Unresolved expression');
  }
  if(mapped){
    // An independent free axis may be traversed inside the reduction.
    // Each destination is a binary32 accumulator. All lanes of one tap
    // share a single row lookup. The reduction order is unchanged.
    check(passes.size===1&&nodes[result].op==='sum32'&&vectors.size>0&&
      nodes.every(n=>!n.lane||!['stridedVector','indexedVector','gatherVector','halfVector'].includes(n.op)));
    const lines=['function('+[...signature,'columns','y','offset'].join(',')+'){'];
    for(const node of nodes)if(!node.lane&&node.id!==result)
      lines.push('  const '+v(node.id)+'='+emit(node)+';');
    lines.push('  y.fill(0,offset,offset+columns);','  for(let j=0;j<n;j++){');
    for(const node of nodes)if(node.op==='rowVector')
      lines.push('    const row'+node.id+'=x'+node.data+'[j];');
    lines.push('    for(let c=0;c<columns;c++){');
    for(const node of nodes)if(node.lane){
      const {id,op,data}=node;
      const expr=op==='rowVector'?'row'+id+'===null?0:row'+id+'[o'+data+'+c]':
        op==='vector'?'x'+data+'[o'+data+'+c*n+j]':emit(node);
      lines.push('      const '+v(id)+'='+expr+';');
    }
    lines.push('      y[offset+c]=Math.fround(y[offset+c]+'+v(nodes[result].args[0])+');',
      '    }','  }','  return y;','}');
    return {definition,source:lines.join('\n'),passes:1,shared:0};
  }
  const lines=['function('+signature.join(',')+'){'];
  for(const node of nodes){
    const {id,op,args,lane}=node;
    if(passes.has(id)){
      if(!lane)lines.push('  let '+v(id)+'='+(op==='max32'?'-Infinity':'0')+';');
      lines.push('  for(let j=0;j<n;j++){');
      const live=new Set();
      function need(i){
        if(!nodes[i].lane||live.has(i))return;
        if(!scratch.has(i)||scratch.get(i).start===id)nodes[i].args.forEach(need);
        live.add(i);
      }
      need(lane?result:args[0]);
      for(const i of live){
        const saved=scratch.get(i);
        const expr=saved&&saved.start!==id?'y[offset+j]':emit(nodes[i]);
        lines.push('    const '+v(i)+'='+expr+';');
      }
      for(const [i,s] of scratch)if(s.start===id&&live.has(i))
        lines.push('    y[offset+j]='+v(i)+';');
      if(lane)lines.push('    y[offset+j]='+v(result)+';');
      else if(op==='sum64')lines.push('    '+v(id)+'+='+v(args[0])+';');
      else lines.push('    '+v(id)+'='+(op==='max32'?'Math.max('+v(id)+',':
        'Math.fround('+v(id)+'+')+v(args[0])+');');
      lines.push('  }');
    }else if(!lane)lines.push('  const '+v(id)+'='+emit(node)+';');
  }
  lines.push('  return '+(output?'y':v(result))+';','}');
  return {definition,source:lines.join('\n'),passes:passes.size,shared:scratch.size};
}

export function compileRows(laws){
  const code=['// Generated by tools/derive-rows.mjs. Do not edit.'];
  const defined=new Map(),aliases=[];
  for(const [label,expression] of Object.entries(laws)){
    const {source,definition}=lowerRow(expression);
    if(!defined.has(definition)){
      const name='row'+defined.size;
      defined.set(definition,name);
      code.push('// '+definition,'const '+name+'='+source+';');
    }
    aliases.push('  ['+JSON.stringify(label)+']:'+defined.get(definition));
  }
  if(code.some(line=>line.includes('decodeHalf(')))code.splice(1,0,"import {decodeHalf} from './half.mjs';");
  code.push('export const rows=Object.freeze({',aliases.join(',\n'),'});');
  const source=code.join('\n')+'\n';
  return source+'export const rowImplementation='+JSON.stringify(identity({source}))+';\n';
}

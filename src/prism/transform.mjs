// Local binder slots have lexical scope. Labels are importer metadata.
// The IR carries incidence, numerical domains and ordered reductions.
// Physical extents, providers and authorization are separate bindings.
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import {identity} from './intent.mjs';

function requireThat(ok,message) {
  if(!ok)throw Error(message);
}
const positive=n=>Number.isSafeInteger(n)&&n>0;
const slot=(list,i)=>Number.isSafeInteger(i)&&i>=0&&i<list.length;
const distinct=a=>Array.isArray(a)&&new Set(a).size===a.length;
const immutable=a=>Object.freeze(Array.from(a));
const keys=(o,allowed)=>o&&Object.keys(o).every(k=>allowed.includes(k));

export function lower(spec) {
  const {axes,domains,inputs,weights,steps,operators,codecs}=spec;
  requireThat([axes,domains,inputs,weights,steps,codecs].every(Array.isArray)&&
    steps.length&&operators,'Invalid indexed program');
  const binders=new Map();
  function axis(i) {
    requireThat(slot(axes,i),'Unknown axis');
    if(!binders.has(i))binders.set(i,binders.size);
    return binders.get(i);
  }
  const types=domains.map(d=>{
    requireThat(d?.kind&&d.semantics,'Missing numerical domain');
    return identity(d);
  });
  function type(i) {
    requireThat(slot(types,i),'Unknown numerical domain');
    return types[i];
  }
  function operand(kind) {
    return ({name,domain,axes:indices},index)=>{
      requireThat(distinct(indices),'Invalid operand axes');
      const dims=immutable(indices.map(axis));
      const dtype=type(domain);
      return {role:name,index,axes:dims,type:dtype,kind:domains[domain].kind,
        key:identity({kind,index,axes:dims,type:dtype})};
    };
  }
  const args=inputs.map(operand('input')),ports=weights.map(operand('weight'));
  const formats=new Map();
  for(const {format,domain,encoding} of codecs){
    requireThat(((Number.isSafeInteger(format)&&format>=0)||(typeof format==='string'&&format.length>0))&&
      !formats.has(format)&&encoding,
      'Invalid codec declaration');
    formats.set(format,{type:type(domain),encoding});
  }
  const plan=[],uses=ports.map(()=>[]),live=new Set();
  for(const node of steps){
    requireThat(keys(node,['op','args','select','reduce','state','output'])&&
      Object.hasOwn(operators,node.op),'Unknown operation');
    const op=operators[node.op];
    requireThat(op?.semantics&&Array.isArray(op.inputs)&&op.inputs.length&&
      op.inputs.length===node.args?.length&&distinct(op.requires)&&op.requires.length&&
      distinct(op.equivalences)&&['reduce','pointwise','reindex'].includes(op.relation),
      'Incomplete operator contract');
    const result=type(op.output);
    const operation=identity({semantics:op.semantics,inputs:op.inputs.map(type),output:result,relation:op.relation});
    const deps=[];
    const operands=node.args.map((ref,j)=>{
      requireThat(keys(ref,['input','weight','step'])&&Object.keys(ref).length===1,'Invalid reference');
      const [[kind,index]]=Object.entries(ref);
      const source={input:args,weight:ports,step:plan}[kind];
      requireThat(slot(source,index),'Missing or noncausal dependency');
      if(kind==='step')deps.push(index);
      const value=source[index];
      requireThat(value.type===type(op.inputs[j]),'Incompatible numerical domain');
      return value;
    });
    const union=new Set(operands.flatMap(v=>v.axes));
    let select=null;
    if(node.select!==undefined){
      const {indices}=node.select;
      const from=axis(node.select.axis);
      requireThat(keys(node.select,['indices','axis'])&&union.has(from)&&slot(args,indices)&&
        args[indices].kind==='index'&&args[indices].axes.length,'Invalid selection relation');
      union.delete(from);
      for(const a of args[indices].axes)union.add(a);
      select={from,indices:args[indices].key};
    }
    const bound=node.reduce??[];
    requireThat(distinct(bound)&&(op.relation==='reduce'?bound.length>0:!bound.length),'Invalid reduction domain');
    const reduction=immutable(bound.map(axis));
    for(const a of reduction)requireThat(union.delete(a),'Unknown reduction axis');
    const free=node.output===undefined?[...union]:node.output.map(axis);
    requireThat(distinct(free)&&(op.relation==='reindex'?Array.isArray(node.output):
      free.length===union.size&&free.every(a=>union.has(a))),'Invalid free axes');
    const prior=node.state??[];
    requireThat(distinct(prior)&&prior.every(i=>slot(args,i)&&args[i].kind==='state'),
      'Invalid predecessor dependency');
    const sources=immutable(operands.map(v=>v.key));
    const state=immutable(prior.map(i=>args[i].key));
    // Axis incidence is local to the operation. A selected dot has the
    // same arithmetic as a dense dot and a different resolution obligation.
    const labels=new Map();
    const local=i=>{if(!labels.has(i))labels.set(i,labels.size);return labels.get(i);};
    const indices=identity({operands:operands.map(v=>v.axes.map(local)),
      select:select&&{from:local(select.from),axes:args[node.select.indices].axes.map(local),
        domain:args[node.select.indices].type},
      free:free.map(local),bound:reduction.map(local),state:prior.map(i=>args[i].type)});
    const key=identity({operation,sources,select,reduction,free,state});
    for(const ref of node.args)if(Object.hasOwn(ref,'weight')){
      uses[ref.weight].push({operation,source:identity(sources.filter(s=>s!==ports[ref.weight].key)),key});
    }
    plan.push(Object.freeze({operation,indices,key,sources,type:result,axes:immutable(free),reduction,state,
      select:select&&Object.freeze(select),requires:immutable(op.requires),
      equivalences:immutable(op.equivalences),deps:immutable(deps)}));
  }
  // The last expression is the root. Dead definitions must not inflate
  // admission or supply authority for a different operation.
  live.add(plan.length-1);
  for(const i of live)for(const j of plan[i].deps)live.add(j);
  requireThat(live.size===plan.length&&uses.every(u=>u.length),'Unreachable definition');
  const definition=plan.at(-1).key;
  for(const [i,p] of ports.entries()) {
    p.uses=immutable(uses[i].map(Object.freeze));
    p.source=p.uses[0].source;
    Object.freeze(p);
  }
  // Verification evidence belongs to the operation, never a model label.
  function obligations(bound) {
    const requirements=new Map();
    const need=(relation,subject)=>{
      const key=identity({relation,subject});
      requirements.set(key,Object.freeze({relation,subject,key}));
      return key;
    };
    const representations=new Map();
    for(const p of ports){
      const b=bound?.get(p.index);
      const profiles=b?[{format:b.format,encoding:b.encoding}]:
        [...formats].filter(([,v])=>v.type===p.type).map(([format,v])=>({format,encoding:v.encoding}));
      requireThat(profiles.length,'Missing representation domain');
      const layout=b?.physical;
      const view=layout&&layout.extents.some((n,i)=>n!==b.shape[i]);
      const key=need('representation',identity({domain:p.type,profiles,
        access:view?'strided':'contiguous',rank:p.axes.length}));
      representations.set(p.key,key);
    }
    for(const op of plan){
      const math=need('mathematical',op.operation);
      const indices=need('index',op.indices);
      const encoding=op.sources.map(key=>representations.get(key)??null);
      need('execution',identity({math,indices,encoding,state:op.state.length,
        obligations:op.requires,equivalences:op.equivalences}));
    }
    return immutable(requirements.values());
  }
  // The verifier supplies the approved receipts independently of the
  // candidates. A provider's own capability advertisement cannot admit it.
  function match(requirements,candidates,verify){
    if(typeof verify!=='function')return [];
    return candidates.filter(c=>isLabel(6,c.provider)&&requirements.every(r=>
      c.evidence?.some(e=>e.requirement===r.key&&isLabel(6,e.receipt)&&
        verify(c.provider,r,e.receipt)===true)));
  }
  const requirements=obligations();
  const eligible=(candidates,verify)=>match(requirements,candidates,verify);
  function family() {
    const sizes=new Map(),bindings=new Map(),layouts=new Map();
    function bind(index,shape,format,view) {
      const port=ports[index];
      requireThat(port&&!bindings.has(index)&&Array.isArray(shape)&&shape.length===port.axes.length&&
        shape.every(positive),'Invalid indexed operand');
      const codec=formats.get(format);
      requireThat(codec&&codec.type===port.type,'Undeclared or incompatible numerical codec');
      for(const [j,a] of port.axes.entries())
        requireThat(!sizes.has(a)||sizes.get(a)===shape[j],'Incompatible contraction axis');
      let physical;
      if(view){
        const {address,offset,extents}=view;
        requireThat(isLabel(6,address)&&offset?.length===shape.length&&
          extents?.length===shape.length&&extents.every(positive)&&shape.every((n,i)=>
            Number.isSafeInteger(offset[i])&&offset[i]>=0&&offset[i]<=extents[i]-n),
          'Invalid physical view');
        // The codec owns byte addressing. These strides refer to logical
        // elements in the declared, fastest-index-first physical tensor.
        const layout=identity({extents,format});
        requireThat(!layouts.has(address)||layouts.get(address)===layout,'Conflicting backing layout');
        let volume=1,base=0;
        const strides=extents.map((n,i)=>{
          const stride=volume;
          base+=offset[i]*stride;
          volume*=n;
          requireThat(Number.isSafeInteger(volume),'Unaddressable physical extent');
          return stride;
        });
        physical=Object.freeze({address,offset:immutable(offset),extents:immutable(extents),
          base,strides:immutable(strides)});
        layouts.set(address,layout);
      }
      for(const [j,a] of port.axes.entries())sizes.set(a,shape[j]);
      const binding=Object.freeze({definition,port:port.key,shape:immutable(shape),format,
        encoding:codec.encoding,physical,uses:port.uses});
      bindings.set(index,binding);
      return binding;
    }
    return {bind,finish(){
      requireThat(bindings.size===ports.length,'Missing indexed operand');
      return immutable(ports.map(p=>bindings.get(p.index)));
    },
    requirements(){this.finish();return obligations(bindings);},
    eligible(candidates,verify){return match(this.requirements(),candidates,verify);},
    resolve(){
      const operands=this.finish();
      const values=new Map(operands.map(v=>[v.port,v]));
      for(const arg of args)values.set(arg.key,Object.freeze({input:arg.index,axes:arg.axes,type:arg.type}));
      return immutable(plan.map((op,step)=>{
        const dependencies=immutable(op.sources.map(key=>values.get(key)));
        const selection=op.select&&values.get(op.select.indices);
        const state=immutable(op.state.map(key=>values.get(key)));
        values.set(op.key,Object.freeze({step,key:op.key}));
        return Object.freeze({op,dependencies,selection,state});
      }));
    }};
  }
  return Object.freeze({definition,ports:immutable(ports),plan:immutable(plan),requirements,family,eligible});
}

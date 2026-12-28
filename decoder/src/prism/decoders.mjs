// Single-position transitions. Bind sizes and numerical parameters separately
// from the relationships. Model adapters end at this module.
import {knownLaws,nonlinearLaws} from './activation-graph.mjs';
import {lower} from './transform.mjs';
import {identity} from './intent.mjs';

const domains=[
  {kind:'number',semantics:'binary32 coefficient decoded from the bound codec'},
  {kind:'number',semantics:'finite binary32 activation'},
  {kind:'index',semantics:'ordered distinct row ordinals'},
  {kind:'state',semantics:'causal KV history'},
  {kind:'state',semantics:'causal convolution history'},
  {kind:'state',semantics:'causal recurrent matrix'},
  {kind:'state',semantics:'ordered pooled key history'},
  {kind:'state',semantics:'ordered preceding token ids'}
];
// Numerical tags come from ggml_type and the safetensors header.
// Row access and matrix contraction are independent codec capabilities.
const contractions=new Map([['BF16','safetensors BF16'],[0,'F32'],[8,'Q8_0'],[12,'Q4_K'],
  [13,'Q5_K'],[14,'Q6_K'],[21,'IQ3_S'],[18,'IQ3_XXS'],[30,'BF16']]);
export const canContract=format=>contractions.has(format);
const codecs=[...contractions,[1,'F16'],[20,'IQ4_NL'],[41,'Q1_0']]
  .map(([format,encoding])=>({format,domain:0,encoding:encoding+' little endian'}));
export const arithmetic='coefficient-f32 / ordered f32 multiply then add / binary64 transcendentals rounded to f32';
function expression(){
  const axes=[],inputs=[],weights=[],steps=[],operators={},successors=[],labels=[];
  const axis=a=>{
    if(!axes.includes(a))axes.push(a);
    return axes.indexOf(a);
  };
  const input=(name,dims,domain=1)=>({input:inputs.push({name,axes:dims.map(axis),domain})-1});
  const weight=(name,...dims)=>({weight:weights.push({name,axes:dims.map(axis),domain:0})-1});
  const domain=a=>'input'in a?inputs[a.input].domain:'weight'in a?0:operators[steps[a.step].op].output;
  function op(name,primitive,args,{out,sum,prior,write,select,attrs={},result=1}={}){
    const semantics={primitive,attrs,arithmetic};
    const declaration={semantics,relation:sum?'reduce':out?'reindex':'pointwise',
      inputs:args.map(domain),output:write?domain(write):result,equivalences:[],requires:[arithmetic]};
    const key=identity(declaration);
    operators[key]=declaration;
    const step={op:key,args};
    if(out)step.output=out.map(axis);
    if(sum)step.reduce=sum.map(axis);
    if(select)step.select=select.input!==undefined?
      {indices:select.input,axis:axis(select.axis)}:{step:select.step,axis:axis(select.axis??'expert')};
    if(write||prior)step.state=[(write??prior).input];
    if(write)successors.push({step:steps.length,input:write.input});
    labels.push(name);
    return {step:steps.push(step)-1};
  }
  const unary=(name,primitive,x,attrs)=>op(name,primitive,[x],{attrs});
  const mul=(name,x,y)=>op(name,'mul',[x,y]);
  const add=(name,x,y)=>op(name,'add',[x,y]);
  function linear(name,x,from,to,select){
    const w=weight(name+'.weight',from,to,...(select?['expert']:[]));
    return op(name,'dot',[w,x],{sum:[from],out:select?[to,'slot']:[to],select});
  }
  // A named mathematical application retains its constituent relations.
  // Only a declared alternative numerical law can replace those relations.
  const applications=new Map();
  function application(result,primitive,args){
    applications.set(result.step,{primitive,args});
    return result;
  }
  function silu(label,sig,x){
    return application(mul(label,x,unary(sig,'sigmoid',x)),'silu',[x]);
  }
  function mlp(x,gate,up,down,ff,select){
    const g=linear(gate,x,'h',ff,select);
    const v=silu(gate+'.silu',gate+'.sigmoid',g);
    const u=linear(up,x,'h',ff,select);
    const y=application(mul(up+'.gated',v,u),'swiglu',[g,u]);
    return linear(down,y,ff,'h',select);
  }
  function specializeApplications(laws){
    if(laws!==nonlinearLaws||!applications.size)return {steps,labels,successors,operators};
    const ops={...operators};
    const expanded=steps.map((step,i)=>{
      const replacement=applications.get(i);
      if(!replacement)return step;
      const {primitive,args}=replacement;
      const signature={...operators[step.op],inputs:args.map(domain),
        semantics:{primitive,attrs:primitive==='spectrum'?operators[step.op].semantics.attrs:{},arithmetic}};
      const key=identity(signature);
      ops[key]=signature;
      return {...step,op:key,args};
    });
    // Walk actual value, selection and successor edges. A constituent with
    // a second consumer survives, even when a fused output no longer uses it.
    const live=new Set([expanded.length-1,...successors.map(s=>s.step)]);
    const use=r=>{if(r?.step!==undefined)live.add(r.step);};
    for(let i=expanded.length-1;i>=0;i--)if(live.has(i)){
      expanded[i].args.forEach(use);
      use(expanded[i].select);
    }
    const index=new Map(),kept=[],names=[];
    const rename=r=>{
      if(r.step===undefined)return r;
      if(!index.has(r.step))throw Error('Unresolved operation dependency');
      return {...r,step:index.get(r.step)};
    };
    for(const [i,node] of expanded.entries())if(live.has(i)){
      const step={...node,args:node.args.map(rename)};
      if(step.select)step.select=rename(step.select);
      index.set(i,kept.length);
      kept.push(step);
      names.push(labels[i]);
    }
    return {steps:kept,labels:names,operators:ops,successors:successors.map(rename)};
  }
  function finish(){
    // Only explicitly specialized primitives acquire a new numerical law.
    function specialize(contraction=arithmetic,laws=null){
      if(laws!==null&&!knownLaws(laws))throw Error('Unknown activation laws');
      const {steps,operators,successors,labels}=specializeApplications(laws);
      const specification=ops=>({axes,inputs,weights,operators:ops,steps,domains,codecs,successors});
      let resolved;
      const source=()=>specification(Object.fromEntries(Object.entries(operators).map(([key,op])=>{
        const name=op.semantics.primitive;
        const profile=name==='dot'?contraction:laws&&Object.hasOwn(laws,name)?laws[name]:arithmetic;
        return [key,profile===arithmetic?op:
          {...op,semantics:{...op.semantics,arithmetic:profile},requires:[profile]}];
      })));
      const build=()=>resolved??=lower(source());
      // A detached expression permits independent relowering. Rebinding a
      // changed graph must still pass its own numerical and state obligations.
      return {get program(){return build();},expression:()=>structuredClone(source()),axes,declared:weights,compile:build,labels,contraction,laws,specialize};
    }
    return specialize();
  }
  return {input,weight,op,unary,linear,mul,add,mlp,silu,application,finish};
}

export function museDecoder(){
  const {input,weight,op,unary,linear,mul,add,mlp,finish}=expression();
  const x=input('hidden',['h']),kv=input('predecessor',[],3);
  const norm=(name,a,epsilon)=>op(name,'rms',[a,weight(name+'.weight','h')],
    {attrs:{epsilon,centered:true}});
  const a=norm('input_layernorm',x,'epsilon');
  const project=(name,to)=>linear('self_attn.'+name+'_proj',a,'h',to);
  function rotated(name,to){
    const split=op(name+'.heads','view',[project(name,to)],{out:['d',to==='q'?'heads':'groups']});
    const unit=unary(name+'.rms','rms',split,{epsilon:'epsilon'});
    const scaled=to==='q'?unary(name+'.scaled','scale',unit,{by:'queryScale'}):unit;
    return unary(name+'.rotary','rotary',scaled);
  }
  const q=rotated('q','q'),k=rotated('k','k');
  const next=op('kv','append',[k,project('v','k')],{write:kv,out:[]});
  const keys=op('keys','keys',[next],{out:['d','heads','visible']});
  const values=op('values','values',[next],{out:['d','heads','visible']});
  const logits=op('logits','scaledDot',[q,keys],{sum:['d'],out:['visible','heads']});
  const probs=unary('probabilities','softmax',logits);
  const mix=op('attention','reduceWeighted',[values,probs],{sum:['visible'],out:['d','heads']});
  const y=op('merged','view',[mix],{out:['q']});
  const gated=mul('attn.gated',y,unary('attn.sigmoid','sigmoid',project('gate','q')));
  const z=add('attention.residual',x,norm('post_attention_layernorm',
    linear('self_attn.o_proj',gated,'q','h'),'postEpsilon'));
  const u=norm('pre_feedforward_layernorm',z,'epsilon');
  const f=mlp(u,'mlp.gate_proj','mlp.up_proj','mlp.down_proj','ff');
  add('hidden',z,norm('post_feedforward_layernorm',f,'postEpsilon'));
  return finish();
}

export function qwenRecurrentDecoder(){return block(true,false);}
export function qwenAttentionDecoder(indexed){return block(false,indexed);}
function block(isRecurrent,indexed){
  const {application,silu,input,weight,op,unary,linear,mul,add,mlp,finish}=expression();
  const x=input('hidden',['h','streams']),history=input('history',[],isRecurrent?4:3);
  const memory=isRecurrent||indexed?input('memory',[],isRecurrent?5:6):null;
  const slice=(name,a,out,after)=>op(name,'slice',[a],{out,attrs:{after}});
  const mean=(name,v)=>unary(name,'scale',v,{by:'mean'});
  function mix(name,x){
    const p='hc_'+name;
    const n=op(p+'.normalized','rms',[x],{attrs:{epsilon:'epsilon'}});
    const flat=op(p+'.flat','view',[n],{out:['wide']});
    const xn=mul(p+'.scaled',flat,weight(p+'_norm.weight','wide'));
    const joined=mean(p+'.mean',linear(p+'_down_inject',xn,'wide','joined'));
    const lo=slice(p+'.low',joined,['lo'],[]);
    const injection=slice(p+'.inject',joined,['streams'],['lo']);
    const act=silu(p+'.silu',p+'.sigmoid',lo);
    const gate=unary(p+'.gate','sigmoid',linear(p+'_up',act,'lo','wide'));
    const gated=op(p+'.gated','view',[mul(p+'.product',xn,gate)],{out:['h','streams']});
    const mixed=mean(p+'.mixed',op(p+'.sum','sum',[gated],{sum:['streams']}));
    function scatter(y){
      const gain=unary(p+'.gain','double',unary(p+'.scatter','sigmoid',injection));
      return add(p+'.residual',x,mul(p+'.out',y,gain));
    }
    return {mixed,scatter};
  }
  const att=mix('attn',x);
  function recurrent(){
    const joined=linear('attn_qkv_gate',att.mixed,'h','qkvz');
    const qkv=slice('qkv',joined,['channels'],[]);
    const z=slice('z',joined,['d','heads'],['channels']);
    const ba=linear('ssm_beta_alpha',att.mixed,'h','ba');
    const beta=unary('beta','sigmoid',slice('beta.raw',ba,['heads'],[]));
    const alpha=add('alpha',slice('alpha.raw',ba,['heads'],['heads']),weight('ssm_dt.bias','heads'));
    const decay=mul('decay',unary('dt','softplus',alpha),weight('ssm_a','heads'));
    const conv=op('conv','conv',[qkv,weight('ssm_conv1d.weight','kernel','channels')],
      {prior:history,out:['channels']});
    op('history','shift',[qkv],{write:history,out:[]});
    const c=silu('conv.silu','conv.sigmoid',conv);
    const unit=(name,after)=>unary(name+'.unit','l2',slice(name,c,['d','groups'],after),{epsilon:'epsilon'});
    const q=unit('q',[]),k=unit('k',['key']),v=slice('v',c,['d','heads'],['key','key']);
    const next=op('memory','delta',[k,v,decay,beta],{write:memory,out:[]});
    const readout=op('readout','readout',[next,q],{out:['d','heads']});
    const norm=op('normalized','rms',[readout,weight('ssm_norm.weight','d')],{attrs:{epsilon:'epsilon'}});
    const gated=mul('gated',norm,unary('z.sigmoid','sigmoid',z));
    const a=op('merged','view',[gated],{out:['inner']});
    return linear('ssm_out',a,'inner','h');
  }
  function attention(){
    const project=(name,to)=>linear(name,att.mixed,'h',to);
    const norm=(name,a,dim)=>op(name,'rms',[a,weight(name+'.weight',dim)],{attrs:{epsilon:'epsilon'}});
    const rotate=(name,a,width)=>application(unary(name,'rotary',a,{width,dimensions:'rotary'}),'spectrum',[a]);
    const split=(name,x,dims)=>op(name,'view',[x],{out:dims});
    const raw=project('attn_q','qgate');
    const half=part=>op('query.'+part,'deinterleave',[raw],{out:['d','heads'],attrs:{part,parts:2}});
    const q=rotate('query.rotary',norm('attn_q_norm',half(0),'d'),'d');
    const k=rotate('key.rotary',norm('attn_k_norm',split('key',project('attn_k','key'),['d','groups']),'d'),'d');
    const v=split('value',project('attn_v','key'),['d','groups']);
    const kv=application(op('kv','append',[k,v],{write:history,out:[]}),'appendHalf',[k,v]);
    const rows=[kv];
    if(indexed){
      const pool=op('index.pool','poolKeys',[project('indexer.k_proj','idx'),
        weight('indexer.k_norm.weight','idx')],{write:memory,out:[]});
      const qi=split('index.query',project('indexer.q_proj','idxQ'),['idx','idxHeads']);
      const query=rotate('index.rotary',norm('indexer.q_norm',qi,'idx'),'idx');
      rows.push(op('visible','selectPools',[query,pool],{out:['visible'],result:2}));
    }
    const keys=op('keys','keys',rows,{out:['d','heads','visible']});
    const values=op('values','values',rows,{out:['d','heads','visible']});
    const scores=op('scores','scaledDot',[q,keys],{sum:['d'],out:['visible','heads']});
    const probs=unary('attention.softmax','softmax',scores);
    const out=application(op('attention','reduceWeighted',[values,probs],{sum:['visible'],out:['d','heads']}),
      'onlineMean',[q,keys,values]);
    const gated=mul('attention.gated',out,unary('gate','sigmoid',half(1)));
    return linear('attn_output',split('merged',gated,['inner']),'inner','h');
  }
  const residual=att.scatter(isRecurrent?recurrent():attention());
  const f=mix('ffn',residual);
  const scores=unary('probabilities','softmax',linear('ffn_gate_inp',f.mixed,'h','expert'));
  const ids=op('selection','top',[scores],{out:['slot'],result:2});
  const routing=op('routing','renormalize',[scores,ids],{out:['slot']});
  const experts=mlp(f.mixed,'ffn_gate_exps','ffn_up_exps','ffn_down_exps','ff',ids);
  const reduced=op('mixture','reduceWeighted',[experts,routing],{sum:['slot']});
  const shared=mlp(f.mixed,'ffn_gate_shexp','ffn_up_shexp','ffn_down_shexp','shared');
  const scalar=op('shared.gate','dot',[weight('ffn_gate_inp_shexp.weight','h'),f.mixed],{sum:['h']});
  const extra=mul('shared',shared,unary('shared.sigmoid','sigmoid',scalar));
  f.scatter(add('combined',reduced,extra));
  return finish();
}

// Text boundaries are ordinary indexed programs. These names are only
// adapter ports. Neither the row provider nor composition inspects them.
export function museTextInput(){
  const {input,weight,op,unary,finish}=expression();
  const id=input('token',['item'],2);
  const x=op('embedding','lookup',[weight('embed_tokens.weight','h','vocab')],
    {select:{...id,axis:'vocab'},out:['h']});
  unary('embedding.normalized','rms',x,{epsilon:'epsilon'});
  return finish();
}
export function museReadout(){
  const {input,weight,op,linear,unary,finish}=expression();
  const x=input('hidden',['h']);
  const y=op('final.norm','rms',[x,weight('model.language_model.norm.weight','h')],
    {attrs:{epsilon:'epsilon',centered:true}});
  const logits=linear('lm_head',y,'h','vocab');
  const scaled=unary('scaled','scale',logits,{by:'multiplier'});
  const soft=unary('softcap','divide',scaled,{by:'cap'});
  unary('logits','scale',unary('bounded','tanh',soft),{by:'cap'});
  return finish();
}
export function greedySelection(){
  const {input,op,finish}=expression();
  op('token','argmax',[input('logits',['vocab'])],{out:['item'],result:2});
  return finish();
}

export function qwenTextInput(){
  const {input,weight,op,finish}=expression();
  const id=input('token',['item'],2);
  const x=op('embedding','lookup',[weight('token_embd.weight','h','vocab')],
    {select:{...id,axis:'vocab'},out:['h']});
  op('streams','repeat',[x],{out:['h','streams']});
  return finish();
}

export function qwenReadout(){
  const {silu,input,weight,op,unary,linear,mul,finish}=expression();
  const x=input('hidden',['h','streams']);
  const norm=unary('norm','rms',x,{epsilon:'epsilon'});
  const flat=op('flat','view',[norm],{out:['wide']});
  const xn=mul('scaled',flat,weight('output_hc_norm.weight','wide'));
  const low=unary('low','scale',linear('output_hc_down',xn,'wide','lo'),{by:'mean'});
  const act=silu('silu','sigmoid',low);
  const gate=unary('gate','sigmoid',linear('output_hc_up',act,'lo','wide'));
  const gated=op('gated','view',[mul('product',xn,gate)],{out:['h','streams']});
  const mixed=unary('mixed','scale',op('sum','sum',[gated],{sum:['streams']}),{by:'mean'});
  linear('output',mixed,'h','vocab');
  return finish();
}

export function tokenConditioning(){
  const {application,silu,input,weight,op,unary,linear,add,mul,finish}=expression();
  const hidden=input('hidden',['h','streams']),token=input('token',['item'],2);
  const previous=input('previous',[],7),history=input('convolution',[],4);
  const context=op('context','tokenHistory',[token],{write:previous,out:[]});
  const ids=op('indices','ngrams',[context],{out:['lookups'],result:2});
  const emb=op('emb','lookup',[weight('per_layer_token_embd.weight','feature','table')],
    {select:{...ids,axis:'table'},out:['h']});
  const flat=(x,label)=>op(label+'.flat','view',[x],{out:['wide']});
  const streams=(x,label)=>op(label+'.streams','view',[x],{out:['h','streams']});
  function norm(x,label){
    const n=unary(label+'.normalized','rms',x,{epsilon:'epsilon'});
    return mul(label,flat(n,label),weight('ple_norm_'+label+'.weight','wide'));
  }
  const key=norm(streams(linear('ple_key',emb,'h','wide'),'projected'),'key');
  const pairs=streams(mul('pair',key,norm(hidden,'query')),'pair');
  const scores=application(op('score','sum',[pairs],{sum:['h']}),'wideSum',[pairs]);
  const gate=unary('gate','signedRootGate',scores,{width:'h',minimum:1e-6});
  const gated=mul('gated',op('value','view',[linear('ple_value',emb,'h','projected')],{out:['h']}),gate);
  const a=norm(gated,'conv');
  const c=op('convolved','conv',[a,weight('ple_conv1d.weight','kernel','channels')],
    {prior:history,out:['channels'],attrs:{stride:'ngram'}});
  op('state','shift',[a],{write:history,out:[]});
  const branch=streams(silu('activated','sigmoid',c),'conv');
  add('residual',hidden,add('update',gated,branch));
  return finish();
}

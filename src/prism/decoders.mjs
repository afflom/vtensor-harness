// Single-position transitions. Bind sizes and numerical parameters separately
// from the relationships. Model adapters end at this module.
import {lower} from './transform.mjs';
import {identity} from './intent.mjs';

const domains=[
  {kind:'number',semantics:'binary32 coefficient decoded from the bound codec'},
  {kind:'number',semantics:'finite binary32 activation'},
  {kind:'index',semantics:'ordered distinct row ordinals'},
  {kind:'state',semantics:'causal KV history'},
  {kind:'state',semantics:'causal convolution history'},
  {kind:'state',semantics:'causal recurrent matrix'}
];
const codecs=[['BF16','safetensors BF16'],[0,'F32'],[8,'Q8_0'],[12,'Q4_K'],[13,'Q5_K'],[14,'Q6_K'],[21,'IQ3_S']]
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
      {indices:select.input,axis:axis(select.axis)}:{step:select.step,axis:axis('expert')};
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
  function mlp(x,gate,up,down,ff,select){
    const g=linear(gate,x,'h',ff,select);
    const v=mul(gate+'.silu',g,unary(gate+'.sigmoid','sigmoid',g));
    const y=mul(up+'.gated',v,linear(up,x,'h',ff,select));
    return linear(down,y,ff,'h',select);
  }
  function compile(){return lower({axes,inputs,weights,operators,steps,domains,codecs,successors});}
  function finish(){
    const program=compile();
    // The diagnostic labels have no role in execution or identity.
    return {program,axes,declared:weights,compile:()=>program,labels};
  }
  return {input,weight,op,unary,linear,mul,add,mlp,finish};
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

export function qwenRecurrentDecoder(){
  const {input,weight,op,unary,linear,mul,add,mlp,finish}=expression();
  const x=input('hidden',['h','streams']),history=input('history',[],4),memory=input('memory',[],5);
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
    const act=mul(p+'.silu',lo,unary(p+'.sigmoid','sigmoid',lo));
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
  const c=mul('conv.silu',conv,unary('conv.sigmoid','sigmoid',conv));
  const unit=(name,after)=>unary(name+'.unit','l2',slice(name,c,['d','groups'],after),{epsilon:'epsilon'});
  const q=unit('q',[]),k=unit('k',['key']),v=slice('v',c,['d','heads'],['key','key']);
  const next=op('memory','delta',[k,v,decay,beta],{write:memory,out:[]});
  const readout=op('readout','readout',[next,q],{out:['d','heads']});
  const norm=op('normalized','rms',[readout,weight('ssm_norm.weight','d')],{attrs:{epsilon:'epsilon'}});
  const gated=mul('gated',norm,unary('z.sigmoid','sigmoid',z));
  const a=op('merged','view',[gated],{out:['inner']});
  const residual=att.scatter(linear('ssm_out',a,'inner','h'));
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

// Metadata-only adapter for the original safetensors artifact. No model
// code is imported. Each tensor must have one semantic role and byte span.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {lower} from '../src/prism/transform.mjs';
import {identity} from '../src/prism/intent.mjs';

const domains=[
  {kind:'number',semantics:'BF16 parameter'},
  {kind:'number',semantics:'real activation subject to provider numerical verification'},
  {kind:'index',semantics:'ordered token indices'},
  {kind:'state',semantics:'authorized causal KV predecessor'},
];

// This builder emits the same slot references and relations as transform.json.
// The source model's configuration is a binding, never an operator name.
function expression(){
  const axes=[],inputs=[],weights=[],steps=[],operators={};
  function axis(label){
    if(!axes.includes(label))axes.push(label);
    return axes.indexOf(label);
  }
  const input=(name,dims,domain=1)=>({input:inputs.push({name,axes:dims.map(axis),domain})-1});
  const weight=(name,...dims)=>({weight:weights.push({name,axes:dims.map(axis),domain:0})-1});
  function op(semantics,args,{sum,output,state,select}={}){
    const signature=args.map(a=>'input'in a?inputs[a.input].domain:'weight'in a?0:1);
    const relation=sum?'reduce':output?'reindex':'pointwise';
    const key=identity({semantics,signature,relation});
    operators[key]={semantics,relation,inputs:signature,output:1,
      equivalences:[],requires:[semantics]};
    const step={op:key,args};
    if(sum)step.reduce=sum.map(axis);
    if(output)step.output=output.map(axis);
    if(state)step.state=[state.input];
    if(select)step.select={indices:select.input.input,axis:axis(select.axis)};
    return {step:steps.push(step)-1};
  }
  const add=(a,b)=>op('elementwise add',[a,b]);
  const mul=(a,b)=>op('elementwise multiply',[a,b]);
  function linear(x,name,from,to,bias=false){
    const w=weight(name+'.weight',from,to);
    const y=op('ordered dot with BF16 weights',[w,x],{sum:[from]});
    return bias?add(y,weight(name+'.bias',to)):y;
  }
  const norm=(x,name='')=>op('RMS over hidden channels with configured epsilon',[x,...(name?[weight(name+'.weight','h')]:[])]);
  const post=(x,name)=>op('post RMS with post_norm_eps and learned scale',[x,weight(name+'.weight','h')]);
  const ln=(x,name)=>op('channel layer norm with learned scale, shift and configured epsilon',
    [x,weight(name+'.weight','v'),weight(name+'.bias','v')]);
  function attention(q,k,v,policy,causal){
    const state=causal?input('predecessor',[],3):undefined;
    const query=op('split query heads',[q],{output:['d','head','position']});
    const keys=op('split and group key heads for visible positions',[k],{output:['d','head','visible'],state});
    const values=op('split and group value heads for visible positions',[v],{output:['d','head','visible'],state});
    const score=op('scaled QK dot over head channels',[query,keys],{sum:['d']});
    const masked=op(policy,[score]);
    const normalized=op('softmax across the visible axis',[masked]);
    const out=op('ordered probability and value reduction',[normalized,values],{sum:['visible']});
    return op('merge heads',[out],{output:['q','position']});
  }
  return {axes,declared:weights,input,weight,linear,norm,post,ln,op,mul,add,attention,
    compile:()=>lower({axes,inputs,weights,steps,operators,domains,
      codecs:[{format:'BF16',domain:0,encoding:'safetensors BF16 little endian'}]})};
}

export function importMuse(archive){
  const {repo,revision,config,files}=archive;
  assert.match(revision,/^[0-9a-f]{40}$/);
  const t=config.text_config,v=config.vision_config;
  assert.equal(config.model_type,'muse_glimmer');
  assert.equal(config.dtype,'bfloat16');
  assert.equal(t.hidden_activation,'silu');
  assert.equal(v.hidden_act,'gelu');
  assert.equal(config.projector_hidden_act,'gelu');
  assert.equal(t.tie_word_embeddings,false);
  assert.equal(t.attention_bias,false);
  assert.equal(t.num_attention_heads%t.num_key_value_heads,0);
  assert.equal(t.layer_rope_theta.length,t.num_hidden_layers);
  assert.equal(t.layer_types.length,t.num_hidden_layers);
  assert.equal(v.layer_types.length,v.num_hidden_layers);
  const inventory=new Map(),filesSeen=new Set();
  let parameters=0;
  for(const file of files){
    assert.match(file.sha256,/^[a-f0-9]{64}$/);
    assert.ok(!filesSeen.has(file.name));
    filesSeen.add(file.name);
    let offset=0;
    for(const [name,info] of Object.entries(file.tensors).sort((a,b)=>a[1].data_offsets[0]-b[1].data_offsets[0])){
      assert.ok(!inventory.has(name),'Duplicate tensor '+name);
      assert.equal(info.dtype,'BF16');
      assert.ok(info.shape.every(n=>Number.isSafeInteger(n)&&n>0));
      const count=info.shape.reduce((a,b)=>a*b,1);
      assert.ok(Number.isSafeInteger(count));
      assert.deepEqual(info.data_offsets,[offset,offset+count*Uint16Array.BYTES_PER_ELEMENT]);
      const address=identity({sha256:file.sha256,offset:file.headerBytes+offset,bytes:info.data_offsets[1]-offset});
      inventory.set(name,{address,shape:info.shape.toReversed(),format:info.dtype});
      offset=info.data_offsets[1];
      parameters+=count;
    }
    assert.equal(file.headerBytes+offset,file.size);
  }
  const tensors=inventory.size;
  const templates=[],bindings=[],contracts=[];
  function stage(name,requires,dimensions,prefixes,build){
    assert.ok(requires.every(r=>templates.some(e=>e.name===r)));
    const b=expression();
    build(b);
    const program=b.compile();
    contracts.push(program);
    templates.push({name,requires,definition:program.definition,operations:program.plan.length,
      ports:program.ports.length,instances:prefixes.length});
    for(const prefix of prefixes){
      const family=program.family();
      for(const port of program.ports){
        const key=prefix+port.role,operand=inventory.get(key);
        assert.ok(operand,'Missing '+key);
        const dims=b.axes;
        // Compiler axis ordinals are canonical, so use the importer declaration
        // order here when checking physical extents against configuration.
        const axes=b.declared[port.index].axes;
        assert.deepEqual(operand.shape,axes.map(i=>dimensions[dims[i]]),key);
        family.bind(port.index,operand.shape,operand.format,
          {address:operand.address,extents:operand.shape,offset:operand.shape.map(()=>0)});
        inventory.delete(key);
      }
      const bound=family.finish();
      assert.equal(family.resolve().length,program.plan.length);
      bindings.push(identity({definition:program.definition,operands:bound.map(o=>o.physical.address)}));
    }
  }
  const lang='model.language_model.',vision='model.vision_tower.';
  const text={h:t.hidden_size,q:t.num_attention_heads*t.head_dim,k:t.num_key_value_heads*t.head_dim,
    ff:t.intermediate_size,vocab:t.vocab_size};
  const image={v:v.hidden_size,q:v.hidden_size,ff:v.intermediate_size,
    patch:inventory.get(vision+'patch_embedder.patch_embedding.weight')?.shape[0],
    table:v.pos_emb_width*v.pos_emb_height,merged:v.hidden_size*v.merge_size**2,
    adapter:config.projector_hidden_size,adapter2:config.projector_hidden_size,h:t.hidden_size};
  assert.equal(image.merged,config.out_hidden_size);
  assert.equal(image.patch%(v.patch_size**2*v.patch_temporal),0);
  assert.equal(image.table,v.max_position_embeddings);
  assert.equal(image.v%v.num_attention_heads,0);
  stage('patches',[],image,[vision],({input,op,weight,linear,add,ln})=>{
    const patches=input('spatiotemporal patches',['patch','position']);
    const x=linear(patches,'patch_embedder.patch_embedding','patch','v');
    const pos=op('bilinear spatial position interpolation',[weight('patch_embedder.position_embedding_table.weight','v','table')],
      {output:['v','position']});
    ln(add(x,pos),'ln_pre');
  });
  const layers=(base,n)=>Array.from({length:n},(_,i)=>base+'layers.'+i+'.');
  stage('vision',['patches'],image,layers(vision,v.num_hidden_layers),({input,op,linear,add,ln,attention})=>{
    const x=input('tokens',['v','position']),a=ln(x,'norm1');
    const project=name=>linear(a,'attn.'+name+'_proj','v','q',true);
    const rotate=x=>op('two-dimensional rotary position encoding',[x]);
    const y=attention(rotate(project('q')),rotate(project('k')),project('v'),
      'bidirectional attention under the layer window or full image mask',false);
    const z=add(x,linear(y,'attn.proj','q','v',true));
    const u=linear(ln(z,'norm2'),'mlp.fc1','v','ff',true);
    add(z,linear(op('erf GELU',[u]),'mlp.fc2','ff','v',true));
  });
  stage('adapter',['vision'],image,['model.'],({input,op,linear,ln})=>{
    const z=ln(input('vision output',['v','position']),'vision_tower.ln_post');
    const x=op('inverse window permutation and channel-major spatial merge',[z],{output:['merged','position']});
    const a=op('erf GELU',[linear(x,'vision_adapter.fc1','merged','adapter')]);
    const b=op('erf GELU',[linear(a,'vision_adapter.fc2','adapter','adapter2')]);
    linear(b,'vision_projection','adapter2','h');
  });
  stage('embedding',['adapter'],text,[lang],({input,weight,op,norm})=>{
    const id=input('token IDs',['position'],2);
    const x=op('embedding lookup',[weight('embed_tokens.weight','h','vocab')],{select:{axis:'vocab',input:id}});
    norm(op('insert visual features at declared media positions',[x,input('media',['h','position'])]));
  });
  stage('decoder',['embedding'],text,layers(lang,t.num_hidden_layers),({input,op,linear,norm,post,add,mul,attention})=>{
    const x=input('predecessor layer',['h','position']),a=norm(x,'input_layernorm');
    const project=(name,dim)=>linear(a,'self_attn.'+name+'_proj','h',dim);
    const rotate=x=>op('layer-conditioned rotary by theta and ordered position',[x]);
    const q=rotate(op('per-head RMS and query scaling',[project('q','q')]));
    const k=rotate(op('per-head RMS',[project('k','k')]));
    const y=attention(q,k,project('v','k'),'causal mask with layer sliding or full visibility',true);
    const gated=mul(y,op('logistic',[project('gate','q')]));
    const z=add(x,post(linear(gated,'self_attn.o_proj','q','h'),'post_attention_layernorm'));
    const u=norm(z,'pre_feedforward_layernorm');
    const gate=linear(u,'mlp.gate_proj','h','ff');
    const activation=mul(mul(gate,op('logistic',[gate])),linear(u,'mlp.up_proj','h','ff'));
    add(z,post(linear(activation,'mlp.down_proj','ff','h'),'post_feedforward_layernorm'));
  });
  stage('readout',['decoder'],text,[''],({input,op,linear,norm})=>{
    const x=norm(input('decoder result',['h','position']),lang+'norm');
    const logits=linear(x,'lm_head','h','vocab');
    op('tanh softcap',[op('output multiplier',[logits])]);
  });
  assert.equal(inventory.size,0,'Unbound parameters');
  assert.ok(t.layer_types.every(k=>['sliding_attention','full_attention'].includes(k)));
  assert.ok(v.layer_types.every(k=>['window_attention','full_attention'].includes(k)));
  const definition=identity(templates.map(({name,requires,definition})=>({requires:requires.map(r=>templates.findIndex(s=>s.name===r)),definition})));
  const report={repo,revision,tensors,parameters,definition,templates,
    bindings:identity({bindings,configuration:identity(config)}),metadata:identity(archive),
    scope:'architecture and metadata only'};
  return {report,contracts,eligible:(candidates,verify)=>contracts.reduce((cs,p)=>p.eligible(cs,verify),candidates)};
}

if(import.meta.main){
  const archive=JSON.parse(readFileSync(new URL('../prism/muse/headers.json',import.meta.url)));
  console.log(JSON.stringify(importMuse(archive).report,null,2));
}

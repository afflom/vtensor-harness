// Replay measured boundary inputs through both provider realizations.
// Hashing, file access, host allocation, and guest creation are untimed.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {activationGraph,nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {deriveRows} from './derive-row-functions.mjs';
import reference from '../prism/nonlinear-layers.json' with {type:'json'};
import inputs from '../prism/decoder-operands.json' with {type:'json'};

const {contracts,source}=deriveRows();
const cases=[];
for(const name of ['muse','qwen']){
  const cfg=inputs[name].config;
  for(const [position,{activations}] of reference[name].steps.entries()){
    function tensor(id){
      const data=readFileSync(join(process.argv[2],name,'reference',position+'.'+id));
      assert.equal(kappa(data),activations[id].kappa);
      return new Float32Array(data.buffer,data.byteOffset,activations[id].words);
    }
    function bind(op,operands,parameters,result){
      const arrays=operands.map(tensor);
      const {words,kappa:expected}=activations[result];
      cases.push({name,position,op,operands,parameters,result,words,expected,arrays});
    }
    if(name==='muse'){
      bind('normalize',['q.heads'],[cfg.d,cfg.epsilon],'q.rms');
      bind('normalize',['k.heads'],[cfg.d,cfg.epsilon],'k.rms');
      bind('sigmoid',['self_attn.gate_proj'],[],'attn.sigmoid');
      bind('softmax',['logits'],[activations.logits.words/cfg.heads],'probabilities');
    }else{
      bind('sigmoid',['beta.raw'],[],'beta');
      bind('sigmoid',['z'],[],'z.sigmoid');
      bind('softmax',['ffn_gate_inp'],[cfg.expert],'probabilities');
      for(const prefix of ['hc_attn','hc_ffn'])
        bind('hyper',[prefix+'.scaled',prefix+'_up'],[cfg.mean],prefix+'.mixed');
    }
  }
}
const programs=['nonlinear','equations'].map(key=>readFileSync('dist/'+key+'.wasm'));
assert.equal(kappa(programs[0]),reference.activation);
const measurements=[];
for(const bytes of [...programs,...programs.toReversed()]){
  const api=activationGraph(bytes,process.availableMemory(),nonlinearLaws);
  const micros={};
  for(const {op,words,arrays,parameters,expected,result} of cases){
    const value=new Float32Array(words);
    const start=performance.now();
    api[op](...arrays,...parameters,value);
    micros[op]=(micros[op]??0)+Math.ceil((performance.now()-start)*1000);
    assert.equal(kappa(new Uint8Array(value.buffer)),expected,result);
  }
  measurements.push({activation:api.implementation,micros,stats:api.stats()});
}
const records=cases.map(({arrays,...record})=>record);
console.log(JSON.stringify({contracts,source:identity(source),reference:identity(reference),
  records,measurements},null,2));

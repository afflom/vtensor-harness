// Replay native KV observations at the actual sliding-window geometry.
// These positions reuse rows and are not a generated conversation.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {trace} from '@opentelemetry/api';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {activationGraph,nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {visible,scores,weighted} from '../src/prism/attention.mjs';
import {counters} from '../src/prism/ordered-attention.mjs';

export async function measureWindow(root,config,steps,kernels,guest){
  const {window,heads,d,groups}=config;
  const read=(i,key)=>{
    const data=readFileSync(join(root,i+'.'+key));
    assert.equal(kappa(data),steps[i].activations[key].kappa);
    const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
    return Float32Array.from({length:steps[i].activations[key].words},(_,j)=>view.getFloat32(j*4,true));
  };
  const rows=steps.map((_,i)=>({key:read(i,'state.key'),value:read(i,'state.value')}));
  const q=read(steps.length-1,'q.rotary');
  const leaves=[];
  for(let i=0;i<window;i++){
    const position=steps.length+i;
    leaves[position%window]={position,...rows[position%rows.length]};
  }
  const build=(at,n)=>n===1?leaves[at]:{left:build(at,n/2),right:build(at+n/2,n/2)};
  const span=2**Math.ceil(Math.log2(window));
  const state={span,position:steps.length+window-1,tree:build(0,span)};
  const view=which=>visible({inputs:[state],config:{...config,visible:window}},which);
  const keys=view('key'),values=view('value');
  const provider=()=>activationGraph(guest,process.availableMemory(),nonlinearLaws);
  const logits=scores({inputs:[q,keys],length:window*heads});
  const probability=provider().softmax(logits,window);
  const expected=weighted(values,probability,new Float32Array(q.length));
  const report={window,heads,d,groups,rows:rows.length,materialized:logits.byteLength+probability.byteLength,
    result:kappa(new Uint8Array(expected.buffer))};
  const sdk=createTelemetry();
  try{
    for(const [name,api] of [['reserved',kernels],['streamed',provider()]]){
      const op=sdk.begin('prism.attention.'+name),stats=counters();
      try{
        const resident=api.stats().resident;
        const loan=api.lend(keys,q.length,0);
        const actual=api.attention([q,keys,values],loan?.data??new Float32Array(q.length),stats);
        assert.equal(resident,api.stats().resident);
        assert.deepEqual(actual,expected);
        loan?.release();
        assert.equal(stats.intermediateBytesAvoided,report.materialized);
        report[name]=stats;
        trace.getSpan(op.context).setAttributes(Object.fromEntries(Object.entries(stats)
          .map(([key,value])=>['prism.attention.'+key,value])));
      }finally{op.end();}
    }
    report.spans=(await sdk.snapshot()).spans.filter(s=>s.name.startsWith('prism.attention.'))
      .map(({name,attributes})=>({name,attributes}));
    assert.equal(report.spans.length,2);
  }finally{await sdk.shutdown();}
  return report;
}

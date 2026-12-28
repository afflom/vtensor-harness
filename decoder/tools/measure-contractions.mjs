// Compare physical realizations on the independently observed input of each projection.
// This is a contraction benchmark, not a continuation or application timing.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {qwenRecurrentDecoder,museDecoder} from '../src/prism/decoders.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {reductionIdentity} from '../src/prism/contractions.mjs';
import operands from '../prism/decoder-operands.json' with {type:'json'};
import layers from '../prism/nonlinear-layers.json' with {type:'json'};
const [weights,references,...additional]=process.argv.slice(2);
const align=n=>Math.ceil(n/4)*4;
assert.ok(additional.every(name=>['compiled','grouped','oriented'].includes(name)));
const guests=['encoded','direct','factored',...new Set(additional)].map(name=>{
  const code=readFileSync('dist/'+name+'-graph.wasm');
  const api=new WebAssembly.Instance(new WebAssembly.Module(code)).exports;
  return {api,name,address:kappa(code)};
});
const costs={},counts={},ordered={};
const coeffCode=readFileSync('dist/decoder.wasm');
const coeff=new WebAssembly.Instance(new WebAssembly.Module(coeffCode)).exports;
for(const [name,build] of Object.entries({qwen:qwenRecurrentDecoder,muse:museDecoder})){
  const {program:{ports,plan},labels}=build().specialize(undefined,nonlinearLaws);
  const {steps}=layers[name];
  const records=counts[name]=[];
  for(const [i,p] of plan.entries()){
    if(JSON.parse(p.meaning).primitive!=='dot')continue;
    const {role}=ports.find(w=>w.key===p.sources[0]);
    const label=labels[plan.findIndex(op=>op.key===p.sources[1])];
    const {shape:[width,rows=1,experts=1],format,sha256}=operands[name].weights.find(w=>w.role===role);
    const tag=format==='BF16'?30:format;
    const file=readFileSync(join(weights,name,role));
    assert.equal(createHash('sha256').update(file).digest('hex'),sha256);
    const digest=createHash('sha256'),coefficientDigest=createHash('sha256');
    const profiles=costs[format]??={};
    const byFormat=ordered[format]??={};
    const run=[...guests,{name:'coefficient',api:coeff}].map(({name:key,api})=>{
      const {memory}=api,at=api.__heap_base.value>>>0;
      const span=rows*api.row_bytes(tag,width),scratch=align(at+span);
      assert.equal(file.length,span*experts);
      const end=align(scratch+width*4+(api===coeff?0:api.input_bytes(tag,width)))+rows*4;
      if(end>memory.buffer.byteLength)memory.grow(Math.ceil((end-memory.buffer.byteLength)/65536));
      const data=new Uint8Array(memory.buffer);
      const cost=api===coeff?null:profiles[key]??={placementMs:0,encodeMs:0,projectMs:0,weightBytes:0,rows:0};
      const scalar=api===coeff||api.project_ordered?
        byFormat[key]??={projectMs:0,weightBytes:0,avoidedBytes:0,rows:0}:null;
      return (id,x)=>{
        const begin=performance.now();
        data.set(file.subarray(id*span,(id+1)*span),at);
        data.set(x,scratch);
        const placed=performance.now();
        let coefficient,packed;
        if(cost){
          const packet=scratch+width*4;
          if(api.project_into)api.encode_into(tag,width,scratch,packet);
          else api.encode(tag,width,scratch);
          const encoded=performance.now();
          let output;
          if(api.project_into){
            output=align(packet+api.input_bytes(tag,width));
            api.project_into(tag,width,at,rows,packet,output);
          }else output=api.project(tag,width,at,rows,scratch);
          cost.projectMs+=performance.now()-encoded;
          cost.placementMs+=placed-begin;
          cost.encodeMs+=encoded-placed;
          cost.weightBytes+=span;
          cost.rows+=rows;
          packed=Buffer.from(memory.buffer,output,rows*4);
          // The ordered result begins earlier and can overlap the packed
          // result. Snapshot only the test observation before reusing it.
          if(scalar)packed=Buffer.from(packed);
        }
        if(scalar){
          const start=performance.now();
          const output=api===coeff?api.project(at,tag,width,rows,scratch):scratch+width*4;
          if(api!==coeff)api.project_ordered_into(tag,width,at,rows,scratch,output);
          scalar.projectMs+=performance.now()-start;
          scalar.rows+=rows;
          if(api===coeff)scalar.weightBytes+=span;
          else scalar.avoidedBytes+=span;
          coefficient=Buffer.from(memory.buffer,output,rows*4);
        }
        return [key,{coefficient,packed}];
      };
    });
    let words=0;
    for(const [position,step] of steps.entries()){
      const x=readFileSync(join(references,name,'reference',position+'.'+label));
      assert.equal(kappa(x),step.activations[label].kappa);
      const target=readFileSync(join(references,name,'reference',position+'.'+labels[i]));
      assert.equal(kappa(target),step.activations[labels[i]].kappa);
      const ids=p.select?new Map(step.routes).get(p.select.indices):[0];
      assert.ok(x.length===width*4||x.length===width*4*ids.length);
      for(const [slot,id] of ids.entries()){
        assert.ok(Number.isInteger(id)&&id>=0&&id<experts);
        const start=x.length===width*4?0:slot*width*4;
        const vector=x.subarray(start,start+width*4);
        const values=Object.fromEntries(run.map(apply=>apply(id,vector)));
        const description=[name,role,position,id].join('/');
        assert.ok(values.encoded.packed.equals(values.direct.packed),description+' packed');
        const actual=values.direct.coefficient;
        for(const name of ['factored',...additional]){
          assert.ok(values[name].packed.equals(values.direct.packed),description+' '+name+' packets');
          assert.ok(values[name].coefficient.equals(actual),description+' '+name+' coefficients');
        }
        assert.ok(actual.equals(values.coefficient.coefficient),description+' coefficients');
        assert.ok(actual.equals(target.subarray(slot*rows*4,(slot+1)*rows*4)),description+' reference');
        digest.update(values.direct.packed);
        coefficientDigest.update(actual);
        words+=rows;
        run.reverse();
      }
    }
    records.push({label:labels[i],format,words,sha256:digest.digest('hex'),coefficientSha256:coefficientDigest.digest('hex')});
  }
}
console.log(JSON.stringify({runtime:process.version,equations:reductionIdentity,operands:identity(operands),
  workload:identity(layers),guests:Object.fromEntries(guests.map(g=>[g.name,g.address])),counts,costs,ordered,coefficient:kappa(coeffCode)},null,2));

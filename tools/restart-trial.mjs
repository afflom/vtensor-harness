// The two evaluators have distinct address spaces. Only the trusted
// root and the next inputs cross the boundary outside the extent store.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {encodedProvider} from './encoded-provider.mjs';
import {directory} from './checkpoint-directory.mjs';
import {importTrunk} from './import-trunk.mjs';
import {openShards} from './trunk-reader.mjs';
import control from '../prism/encoded-comparison.json' with {type:'json'};

const [build,dir,lib,storage]=process.argv.slice(2);
const scope=identity({comparison:identity(control),prompt:control.tokens});
async function evaluate(pin){
  const started=performance.now();
  const files=await openShards();
  try{
    const {spec}=await importTrunk(build);
    const {rows,contraction}=encodedProvider(join(dir,'encoded.node'),lib,process.availableMemory());
    const graph=bindQwenText(spec,files.read,contraction).greedy;
    assert.equal(graph.binding,control.binding);
    const lease=directory(storage,{scope,signal:files.signal,capacity:process.availableMemory(),
      authorize:({action,binding,subject})=>binding===graph.binding&&(action==='retain'?
        subject===control.steps[control.tokens.length-1].successor:subject===pin)});
    let scores;
    const run=graph.probe(rows,(label,value)=>{
      if(label==='output')scores=kappa(new Uint8Array(value.buffer,value.byteOffset,value.byteLength));
    },files.signal);
    files.check();
    const startupMs=performance.now()-started;
    const steps=[];
    let previous,token,restored;
    if(pin){
      const result=run.restore(pin,lease);
      previous=result.successor;
      token=result.output[0];
      const {reads,products}=run.stats();
      assert.equal(products,0);assert.equal(reads,0);
      assert.equal(previous.position,control.tokens.length-1);
      assert.equal(previous.key,control.steps[previous.position].successor);
      assert.equal(token,control.steps[previous.position].token);
      restored={reads,products,equivalent:result.equivalent,bytes:result.payload,costs:result.costs};
    }
    const start=performance.now();
    for(let i=previous?previous.position+1:0;i<(pin?control.steps.length:control.tokens.length);i++){
      files.check();
      const input=i<control.tokens.length?control.tokens[i]:token;
      scores=undefined;
      const {output,successor}=run(Uint32Array.of(input),previous);
      files.check();
      token=output[0];
      const step={input,token,predecessor:previous?.key??null,successor:successor.key,scores};
      for(const [name,v] of Object.entries(step))assert.equal(v,control.steps[i][name],name);
      steps.push(step);
      previous=successor;
    }
    const elapsedMs=performance.now()-start;
    const {reads,products}=run.stats();
    const retained=pin?undefined:run.retain(previous,lease);
    files.check();
    files.close();
    assert.equal(rows.stats().poolLiveBytes,0);
    return {steps,retained,restored,reads,products,startupMs,elapsedMs};
  }finally{files.close();}
}

if(storage){
  const {pin}=JSON.parse(readFileSync(0,'utf8'));
  console.log(JSON.stringify(await evaluate(pin)));
}else{
  const scratch=mkdtempSync(join(dir,'state.'));
  try{
    function child(pin){
      return JSON.parse(execFileSync(process.execPath,[fileURLToPath(import.meta.url),build,dir,lib,scratch],
        {input:JSON.stringify({pin}),encoding:'utf8',stdio:['pipe','pipe','inherit']}));
    }
    const before=child();
    console.error('prefix retained',before.products,'products',before.retained.costs.writtenBytes,'bytes');
    const after=child(before.retained.address);
    assert.equal(before.retained.equivalent,after.restored.equivalent);
    assert.equal(before.steps.length+after.steps.length,control.steps.length);
    assert.ok(after.steps.length>0);
    console.log(JSON.stringify({comparison:identity(control),scope,before,after},null,2));
  }finally{rmSync(scratch,{recursive:true});}
}

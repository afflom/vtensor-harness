// Teacher-force identical prefixes. Change only the arithmetic of matrix products.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {openShards} from './trunk-reader.mjs';
import {fixture} from './trunk-fixture.mjs';
import {importTrunk} from './import-trunk.mjs';
import profile from '../prism/trunk.json' with {type:'json'};
import trial from '../prism/trunk-comparison.json' with {type:'json'};
import native from '../prism/trunk-native.json' with {type:'json'};

const [build,dir,lib]=process.argv.slice(2);
const files=await openShards();
try{
  const {spec,report}=await importTrunk(build);
  assert.deepEqual(report,profile);
  assert.equal(native.comparison,identity(trial));
  assert.equal(trial.profile,identity(profile));
  const inputs=trial.steps.map(s=>s.input);
  assert.deepEqual(inputs,native.rows.map(s=>s.input));
  const result={comparison:identity(trial),serving:identity(native),
    libraries:Object.fromEntries(['ggml-cpu','ggml-base'].map(name=>
      [name,kappa(readFileSync(join(lib,'lib'+name+'.so')))]))};
  for(const mode of ['roundtrip','encoded']){
    files.check();
    fixture(dir,spec,inputs);
    execFileSync(join(dir,'profile'),[mode,String(inputs.length)],{cwd:dir,stdio:'inherit'});
    files.check();
    const last=report.layout.length-1;
    result[mode]=inputs.map((input,i)=>{
      const read=(stage,key)=>readFileSync(join(dir,'reference',[i,stage,key].join('.')));
      const token=read(last,'token').readUInt32LE();
      const bytes=read(last-1,'output');
      const logits=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/Float32Array.BYTES_PER_ELEMENT);
      let sum=0;
      for(const value of logits){
        assert.ok(Number.isFinite(value)&&value<=logits[token]);
        sum+=Math.exp(value-logits[token]);
      }
      return {input,token,scores:kappa(bytes),logprob:-Math.log(sum)};
    });
    rmSync(join(dir,'reference'),{recursive:true});
  }
  console.log(JSON.stringify(result,null,2));
}finally{files.close();}

// One live physical implementation at a time. Counterbalance process
// order. No IPC payload contains an operand, score buffer or prefix state.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {measureProvider} from './inference-trial.mjs';
import direct from '../prism/semantic-trunk.json' with {type:'json'};
import factored from '../prism/factor-trunk.json' with {type:'json'};

const [build,dir,name,path]=process.argv.slice(2);
const proofs=new Map(Object.entries({direct,factored}));
if(name){
  const report=await measureProvider(build,[dir,dir],proofs.get(name));
  writeFileSync(path,JSON.stringify(report),{flag:'wx',mode:0o600});
}else{
  const sequence=[...proofs.keys()];
  const folder=mkdtempSync(join(tmpdir(),'prism-lowering-'));
  const trials=[];
  try{
    let expected;
    for(const variant of [...sequence,...sequence.toReversed()]){
      const out=join(folder,String(trials.length));
      execFileSync(process.execPath,[fileURLToPath(import.meta.url),build,dir,variant,out],{stdio:'inherit'});
      const report=JSON.parse(readFileSync(out));
      for(const s of report.samples){
        const result=s.boundaries.map(({position,successor,token,scores,words,products,hits})=>
          ({position,successor,token,scores,words,products,hits}));
        expected??=result;
        assert.deepEqual(result,expected);
      }
      trials.push({variant,...report});
    }
    console.log(JSON.stringify(trials,null,2));
  }finally{rmSync(folder,{recursive:true,force:true});}
}

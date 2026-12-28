// Measure one realization per process. The control opens and closes
// in the same order as the candidate. Only immutable fixtures are shared.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compareProviders} from './compare-factors.mjs';
import direct from '../prism/semantic-trunk.json' with {type:'json'};
import compiled from '../prism/packing-trunk.json' with {type:'json'};

const [build,dir,guest,file]=process.argv.slice(2);
const variants=new Map(Object.entries({direct,compiled}));
if(guest){
  assert.ok(variants.has(guest));
  const result=await compareProviders(build,dir,{[guest]:variants.get(guest)});
  writeFileSync(file,JSON.stringify(result),{flag:'wx',mode:0o600});
}else{
  const folder=mkdtempSync(join(tmpdir(),'prism-packets-'));
  const runs=[],order=[...variants.keys()];
  try{
    let expected;
    for(const name of [...order,...order.toReversed()]){
      const path=join(folder,String(runs.length));
      const begin=performance.now();
      execFileSync(process.execPath,[fileURLToPath(import.meta.url),build,dir,name,path],{stdio:'inherit'});
      const elapsedMs=performance.now()-begin;
      const result=JSON.parse(readFileSync(path));
      assert.deepEqual(result.released,[0]);
      for(const sample of result.trials){
        const summary=sample.boundaries.map(({position,token,successor,words,scores,products,hits})=>
          ({position,token,successor,words,scores,products,hits}));
        expected??=summary;
        assert.deepEqual(summary,expected);
      }
      runs.push({name,elapsedMs,...result});
    }
    console.log(JSON.stringify(runs,null,2));
  }finally{rmSync(folder,{recursive:true,force:true});}
}

// One shared provider exits completely before another opens the same three
// frontiers. The parent conveys only approved roots over a private descriptor.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,openSync,closeSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {identity} from '../src/prism/intent.mjs';
import {measureFamily} from './shared-provider.mjs';
import earlier from '../prism/row-coverage.json' with {type:'json'};
import priorManifest from '../prism/row-runtime.json' with {type:'json'};
import {decoderRuntime} from './decoder-runtime.mjs';
import report from '../prism/coverage.json' with {type:'json'};
import text from '../prism/semantic-trunk.json' with {type:'json'};

const [build,directory,root,mode]=process.argv.slice(2);
if(mode==='worker'){
  const {name,scope,pins}=JSON.parse(readFileSync(0));
  const result=await measureFamily(build,directory,[name],undefined,{root,scope,pins});
  writeFileSync(join(root,name),JSON.stringify(result),{flag:'wx',mode:0o600});
}else{
  // The previous checkout supplies its own verifier, grants and guest.
  // The old measurements cannot confer authority on the new process.
  const prior=resolve(root);
  assert.deepEqual(await decoderRuntime(prior),priorManifest);
  const selection=report.calibrations.find(c=>c.name==='planes');
  assert.notEqual(selection.admission.runtime,identity(priorManifest));
  const path=mkdtempSync(join(tmpdir(),'prism-frontiers-'));
  const scope=identity({demand:selection.demand,boundary:text.tokens.length});
  try{
    function run(reference,base,pins){
      const {name}=reference;
      const request=join(path,name+'.request');
      writeFileSync(request,JSON.stringify({name,scope,pins}),{flag:'wx',mode:0o600});
      const fd=openSync(request,'r');
      try{
        execFileSync(process.execPath,[join(base,'tools','coverage-restart.mjs'),
          resolve(build),resolve(directory),path,'worker'],{cwd:base,stdio:[fd,'ignore','inherit']});
      }finally{closeSync(fd);}
      const result=JSON.parse(readFileSync(join(path,name)));
      for(const k of ['provider','subject','definition','authority','scope'])
        assert.equal(result.descriptor[k],reference.admission[k]);
      assert.equal(result.demand,selection.demand);
      return result;
    }
    const first=run(earlier.calibrations.find(c=>c.activation!==selection.activation&&c.module!==selection.module),prior);
    const second=run(selection,process.cwd(),first.moves.map(({client,pin})=>({client,pin})));
    const sample=({client,position,observed,successor,products})=>({client,position,observed,successor,products});
    assert.deepEqual([...first.steps,...second.steps].map(sample),selection.steps.map(sample));
    console.log(JSON.stringify({first,second},null,2));
  }finally{rmSync(path,{recursive:true,force:true});}
}

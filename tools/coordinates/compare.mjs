import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {availableParallelism,tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {createHash} from 'node:crypto';
const [root,prior,current]=process.argv.slice(2);
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const tmp=mkdtempSync(join(tmpdir(),'prism-views-'));
try {
  const check=join(tmp,'check'),lib=resolve(root,'build/bin');
  execFileSync('c++',['-O2','-std=c++17','-I'+resolve(root,'llama.cpp/ggml/include'),
    'tools/coordinates/check.cpp','-L'+lib,'-Wl,-rpath,'+lib,'-lggml','-lggml-base','-o',check]);
  const threads=availableParallelism();
  let reference;
  const measurements=[prior,current].map(path=>{
    const provider=sha(path);
    const trials=[1,threads].map(team=>{
      const output=execFileSync(check,[resolve(path),String(team)],{stdio:['ignore','pipe','pipe']});
      reference??=output;
      assert(output.length&&output.equals(reference),'provider or team changed a numerical result');
      return {team,words:output.length/Float32Array.BYTES_PER_ELEMENT,digest:kappa(output)};
    });
    return {provider,trials};
  });
  console.log(JSON.stringify({threads,fixture:sha('tools/coordinates/check.cpp'),measurements},null,2));
}finally{rmSync(tmp,{recursive:true,force:true});}

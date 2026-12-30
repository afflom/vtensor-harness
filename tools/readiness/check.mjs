import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import prior from '../../prism/ordering/result.json' with {type:'json'};
import model from '../../prism/trunk.json' with {type:'json'};

export const widths=[...new Set([
  prior.cold.runs[0].work.prefill,...prior.teams.isolated.map(row=>row.timings.prompt_n),
  model.parameters.expert,model.parameters.attention.top
])];
export const fixture='tools/readiness/check.cpp';
export function validate(rows){
  assert.deepEqual(rows.map(row=>row.width),widths);
  for(const {bytes,descriptors} of rows){
    assert(Number.isSafeInteger(bytes)&&bytes>0);
    assert(Number.isSafeInteger(descriptors)&&descriptors>0);
  }
}
export function checkLayouts(root){
  const dir=mkdtempSync(join(tmpdir(),'prism-layout-'));
  try{
    const build=resolve(root,'.local/build'),lib=join(build,'native/build/bin');
    const bin=join(dir,'check');
    execFileSync('c++',['-O2','-std=c++17','-I'+join(build,'native/llama.cpp/ggml/include'),
      fixture,'-L'+lib,'-Wl,-rpath,'+lib,'-lggml','-lggml-base','-o',bin]);
    const rows=execFileSync(bin,[join(build,'provider/release/libvtensor_backend.so'),...widths.map(String)],
      {encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim().split('\n').map(line=>{
        const [width,bytes,descriptors,...rest]=line.split(' ').map(Number);
        assert.equal(rest.length,0);
        return {width,bytes,descriptors};
      });
    validate(rows);
    return rows;
  }finally{rmSync(dir,{recursive:true,force:true});}
}
if(import.meta.main)console.log(JSON.stringify(checkLayouts(process.argv[2]),null,2));

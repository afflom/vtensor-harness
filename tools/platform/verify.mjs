// Pin the platform separately from individual experiments. Never issue a
// replacement receipt on ordinary replay or admit a previous physical grant.
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {compile} from './compile.mjs';
import {graph,read,sources} from '../headers/verify.mjs';
import {check,consoleCall,issue,writeRecord} from '../qualify-flows.mjs';
import {identity} from '../../src/prism/intent.mjs';

const files=['tools/platform/compile.mjs','tools/platform/verify.mjs','test/browser-platform.test.mjs',
  'src/prism/admission.mjs','src/prism/facets.mjs','src/prism/simd.mjs','src/prism/intent.mjs',
  'prism/obligations/platform.mjs','prism/obligations/resolution.mjs','prism/obligations/support.mjs',
  'tools/continuous/check-site.mjs','tools/worker-identity.mjs','bare-metal/context/system/contract.mjs'];
export async function verify(dir='prism/platform',publish=false){
  const summary=await compile();
  const {targets,image,catalog,operations,...claims}=summary;
  const plan=graph([
    ['profile',[],{catalog,sources:sources(files)}],
    ...targets.map((t,i)=>['target'+i,['profile'],t]),
    ['closure',targets.map((_,i)=>'target'+i),claims],
    ['browser',['closure'],{image,operations}]
  ]);
  if(publish){
    for(const name of ['binding','equivalence'])assert(!existsSync(join(dir,name+'.json')));
    const witness=await consoleCall('prism_verify_standards',{});
    assert.equal(identity(witness),catalog,'Console witness changed since review');
    const receipt=await issue(plan);
    check(plan,receipt);
    writeRecord(join(dir,'binding.json'),summary);
    writeRecord(join(dir,'equivalence.json'),receipt);
  }
  assert.deepEqual(summary,read(dir,'binding'));
  return check(plan,read(dir,'equivalence'));
}
if(import.meta.main)console.log(await verify(process.argv[2],process.argv[3]==='issue'));

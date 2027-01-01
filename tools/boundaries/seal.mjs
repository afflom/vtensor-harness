// A new browser acceptance witness changes the production graph. The
// portable decoder package includes this witness and its exact evidence.
// Reissue both in dependency order, retaining unrelated numerical receipts.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,symlinkSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {issue,writeRecord,check} from '../qualify-flows.mjs';
import {requests} from '../leaf-contract.mjs';
import {verify} from './verify.mjs';
const read=file=>JSON.parse(readFileSync(file));
const service='prism/production-flow.json',manifest='decoder/distribution.json';
const receipt='prism/decoder-receipts.json';
const snapshots=[service,manifest,'decoder/'+receipt].map(f=>[f,read(f)]);
const scratch=mkdtempSync(join(tmpdir(),'prism-image-'));
const folder=join(scratch,'decoder');
const run=(args,cwd)=>execFileSync(process.execPath,args,{cwd,encoding:'utf8'});
try{
  await verify('prism/boundaries',true);
  const record=await issue(requests.production);
  const host=check(requests.production,record);
  console.log('production',host);
  const files=read(manifest);
  const witness='prism/boundaries/lifecycle.json';
  assert(readFileSync('test/pages.test.mjs','utf8').includes('../'+witness));
  if(!files.paths.includes(witness))files.paths.push(witness);
  writeRecord(service,record);
  writeRecord(manifest,{...files,host});
  run(['tools/assemble-decoder.mjs',folder]);
  symlinkSync(resolve('node_modules'),join(folder,'node_modules'),'dir');
  const plan=JSON.parse(run(['--input-type=module','-e',
    "import {request} from './tools/distribution.mjs';console.log(JSON.stringify(request()))"],folder));
  const decoded=await issue(plan);
  const records=[...(decoded.prior??[]),{checkpoint:decoded.checkpoint,verification:decoded.verification}];
  writeRecord(join(folder,receipt),records);
  const result=JSON.parse(run(['tools/distribution.mjs'],folder));
  assert.equal(result.root,check(plan,decoded));
  writeRecord('decoder/'+receipt,records);
  console.log(result);
}catch(e){
  for(const [file,data] of snapshots)writeRecord(file,data);
  throw e;
}finally{rmSync(scratch,{recursive:true,force:true});}

// Build an independent, relocatable package from the two source sets.
// The service tree stays unchanged. All files in the archive are named
// in the contract before the output directory is created.
import {build} from 'esbuild';
import {symlinkSync,unlinkSync,copyFileSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import inputs from '../decoder/distribution.json' with {type:'json'};
import worker from '../prism/production-flow.json' with {type:'json'};

const [dest,...extra]=process.argv.slice(2);
assert.ok(dest&&!extra.length&&!existsSync(dest),'Expected a new decoder package directory');
assert.equal(inputs.host,worker.checkpoint.checkpointKappa);
const files=new Map();
const assembled='dist/portable-text.mjs';
for(const name of inputs.paths){
  assert.ok(/^[a-zA-Z0-9_.\/-]+$/.test(name)&&!name.split('/').some(p=>!p||p==='.'||p==='..'));
  assert.ok(!files.has(name));
  if(name===assembled)continue;
  const source=inputs.local.includes(name)?join('decoder',name):name;
  assert.ok(existsSync(source),source);
  files.set(name,source);
}
assert.equal(files.size+1,inputs.paths.length);
assert.ok(inputs.local.every(name=>files.has(name)));
const root=resolve(dest);
mkdirSync(root,{recursive:true});
function copy(path,source){
  const target=join(root,path);
  mkdirSync(dirname(target),{recursive:true});
  copyFileSync(source,target);
}
for(const [path,source] of files)copy(path,source);
copy('distribution.json','decoder/distribution.json');
const receipt='prism/decoder-receipts.json';
copy(receipt,join('decoder',receipt));
async function portable(){
  const result=await build({absWorkingDir:root,entryPoints:['src/prism/text-provider.mjs'],
    bundle:true,platform:'browser',format:'esm',metafile:true,preserveSymlinks:true,write:false});
  assert.equal(result.outputFiles.length,1);
  assert.ok(Object.values(result.metafile.outputs).every(o=>!o.imports.length));
  const bytes=result.outputFiles[0].contents;
  const recorded=JSON.parse(readFileSync(join(root,'prism/linked-text.json'))).portable.bundle;
  assert.equal(kappa(bytes),recorded);
  writeFileSync(join(root,assembled),bytes,{flag:'wx'});
}
const link=join(root,'node_modules');
symlinkSync(resolve('node_modules'),link,'dir');
try{await portable();}finally{unlinkSync(link);}

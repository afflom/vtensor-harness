// Specialize the existing archive step to an arithmetic-only release.
// The JS worker remains identical. The active image changes independently.
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import {verify} from './verify.mjs';
verify('prism/linear-use');
const path=new URL('../settle/archive.mjs',import.meta.url);
registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==path.href)return r;
  let source=Buffer.from(r.source).toString();
  const edit=(a,b)=>{source=replace(source,a,b);};
  edit("const root='settle';","const root='linear-use';");
  edit("import {bind} from './confirm.mjs';","import {evaluate} from '../column-domain/verify.mjs';");
  const start=source.indexOf('const {selection:choice}'),end=source.indexOf('const history=',start);
  edit(source.slice(start,end),`const choice=evaluate('prism/'+root);
assert.deepEqual(choice,JSON.parse(read('prism/'+root+'/selection.json')).selection);
assert.equal(choice.promote,true);
const sample=JSON.parse(read('prism/'+root+'/lifecycle.json'));
assert.equal(sample.wasmSha256,choice.selected);
assert.equal(publishedWorker(),sample.worker.workerSha256);
const site=current();
assert.deepEqual(Object.values(site).filter(x=>x===choice.combined.control),[choice.combined.control]);
`);
  edit('../prism/joins/lifecycle.json','../prism/settle/lifecycle.json');
  edit('import {predecessor}', 'import {predecessor as archivedInput}');
  edit('path,predecessor(path)','path,archivedInput(path)');
  return {...r,source};
}});
await import(path);
await import('node:child_process').then(({execFileSync})=>execFileSync(process.execPath,['tools/linear-use/lineage.mjs']));

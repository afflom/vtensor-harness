// Resolve the arithmetic image from the independently sealed comparison.
// The lexical hook binds this fresh validator instance only. Historical
// receipts keep their own identities and never see this module graph.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import assert from 'node:assert/strict';
import parent from '../../prism/settle/lifecycle.json' with {type:'json'};
const file=process.argv[3];
const read=path=>JSON.parse(readFileSync(path));
const {decision:{eligible,selected},selection}=read(join(dirname(file),'selection.json'));
assert(eligible&&selection.promote);
assert.equal(selected,selection.combined.candidate);
assert.equal(selection.combined.control,parent.wasmSha256);
assert.notEqual(selected,parent.wasmSha256);
const target=new URL('../ready/observe.mjs',import.meta.url).href;
const entry=new URL('../settle/observe.mjs',import.meta.url).href;
const suffix='?arithmetic='+selected;
const hook=registerHooks({
  resolve(specifier,context,next){
    const result=next(specifier,context);
    if((context.parentURL===entry||context.parentURL?.endsWith(suffix))&&result.url.endsWith('/observe.mjs'))
      return {...result,url:result.url+suffix};
    return result;
  },
  load(url,context,next){
  const result=next(url,context);
  if(url!==target+suffix)return result;
  const text=Buffer.from(result.source).toString();
  const marker='assert.deepEqual(sample[key],previous[key]);';
  assert.equal(text.split(marker).length,2);
  return {...result,source:text.replace(marker,
    'assert.deepEqual(sample[key],key==="wasmSha256"?'+JSON.stringify(selected)+':previous[key]);')};
}});
if(process.argv[2]!=='replay')await import('../settle/suite.mjs');
const {verifySample}=await import('../settle/observe.mjs');
hook.deregister();
const sample=read(file);
assert.equal(sample.wasmSha256,selected);
for(const key of ['binding','worker','weights','equations','headers'])assert.deepEqual(sample[key],parent[key]);
verifySample(sample);

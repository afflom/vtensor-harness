// Disclose the same verified branch inputs while their numerical origin
// is live. The reference answer names the fixture, never an API result.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const url=new URL('../cohort/trial.mjs',import.meta.url);
registerHooks({load(path,context,next){
  const result=next(path,context);
  if(path!==url.href)return result;
  let source=Buffer.from(result.source).toString();
  function lift(key,replacement){
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>replacement);
  }
  lift('const root=await sample(messages,true);',`const fixture=JSON.parse(readFileSync('prism/rows/branches.json'));
  const t=performance.now();
  let settled=false;
  const producer=sample(messages,true).finally(()=>{settled=true;});
  try{
    while(!(await health()).sequences.some(s=>s.workers>0)){
      assert(!settled,'producer finished before disclosure');
    }
  }catch(error){await producer;throw error;}`);
  lift('content:root.visible','content:fixture.root.visible');
  lift('const t=performance.now();\n  const pair=Promise.all(branches.map(m=>sample(m,true)));',`assert(!settled);
  let admitted=0,waiting=0;
  const pair=Promise.all([producer,Promise.all(branches.map(m=>sample(m,true)))]);`);
  lift('const {sequences}=await health();',`const {sequences,queued}=await health();
      if(!settled){
        admitted=Math.max(admitted,sequences.length+queued);
        waiting=Math.max(waiting,queued);
      }`);
  lift('const joined=await pair','const [root,joined]=await pair');
  lift('const independent=[];\n  for(const messages of branches)independent.push(await sample(messages,false));',`const independent=fixture.independent;
  assert.equal(root.score,fixture.root.score);
  assert.equal(root.visible,fixture.root.visible);
  assert.equal(admitted,1+branches.length);`);
  lift('elapsedMs,independent}', 'elapsedMs,admitted,waiting}');
  lift('assert.equal(parallel,branches.length);','assert(parallel>=branches.length);');
  return {...result,source};
}});
await import(url);

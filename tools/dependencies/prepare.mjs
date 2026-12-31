// Lift the serializer's coordinate proof into admission. No independent
// tokenizer, chat template, worker or numerical implementation.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import parent from '../../prism/rows/result.json' with {type:'json'};
import model from '../../prism/harness-model.json' with {type:'json'};
import {patchSet} from '../release-contract.mjs';
assert.equal(model.modelKappa,parent.build.modelKappa);
assert.equal(patchSet(),parent.build.patchKappa);
const read=name=>readFileSync('src/'+name+'.mjs','utf8');
function lower(name,relations){
  let source=read(name);
  for(const [key,value] of relations){
    assert.equal(source.split(key).length,2,String(key));
    source=source.replace(key,()=>value);
  }
  writeFileSync('src/'+name+'.mjs',source);
}
const handoff=read('native/handoff');
const operation=handoff.match(/async function call\(backend,path,body\)\{[\s\S]*?\n\}/)[0];
const projection=/const \{prompt\}=await call\(backend,'\/apply-template',body\);\s*requireState\(typeof prompt==='string'\);\s*const \{tokens\}=await call\(backend,'\/tokenize',\{content:prompt,add_special:true,parse_special:true\}\);\s*const coordinate=coordinates\(tokens,claim.owner\);/g;
const sites=handoff.match(projection);
assert.equal(sites.length,2);
assert.equal(sites[0].replaceAll(/\s/g,''),sites[1].replaceAll(/\s/g,''));
const query=operation.replace('function call(backend,path,body)','function query(backend,path,body,signal)')
  .replace('path,body,backend.signal','path,body,signal').replace('  await backend.waitIdle();\n','');
assert(!query.includes('waitIdle')&&query.includes('send(path,body,signal)'));
const render=sites[0].replaceAll('await call(backend,','await request(');
const emit=`
${query}
// These endpoints read the immutable template and vocabulary only. Slot
// operations continue to join the numerical worker through call().
export function projectInput(backend,body,claim,signal,sdk){
  let result;
  return ()=>result??=sdk.run('prism.input.coordinates',async span=>{
    signal.throwIfAborted();
    const request=(path,payload)=>query(backend,path,payload,signal);
    ${render}
    span.dependency('projected',tokens.length);
    return {length:tokens.length,coordinate};
  });
}
`;
// A disclosure is an ordering witness only. Leave the receiving worker's
// own tokenization, generation and authenticated slot proof untouched.
lower('native/handoff',[[operation,operation+emit]]);
lower('telemetry',[
  ['      placement(reason,positions) {',`      dependency(reason,positions) {
        span.setAttributes({'prism.input.relation':reason,
          'prism.input.positions':positions});
      },
      placement(reason,positions) {`]
]);
lower('native/api',[
  ["import { retire } from './handoff.mjs';","import { retire,projectInput } from './handoff.mjs';"],
  ['    return pool.acquire(abort,key,context,row);',`    if(row){
      row.signal=abort;
      row.project=projectInput(backend,body,context,abort,sdk);
      row.observe=positions=>{
        const op=sdk.begin('prism.input.dependency');
        op.dependency(positions?'predecessor':'independent',positions);
        op.end();
      };
    }
    return pool.acquire(abort,key,context,row);`]
]);
lower('native/sequences',[
  ['export function sequences(primary,extend){',read('prism/input-dependency')+'\nexport function sequences(primary,extend){'],
  ['      let lease;','      if(task.row&&[...running].some(s=>inputDependency(task,s,reconsider,()=>waiting.has(task)&&running.has(s))))continue;\n      let lease;'],
  ['slot.source=task.row.key;','{slot.source=task.row.key;slot.read=task.row;}']
]);

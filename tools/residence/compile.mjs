// Observe the admitted binder in an isolated import. Preserve its complete
// input and validation path. No model payload is needed at this stage.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {demand,uses} from '../../native/residence/demand.mjs';
import {importTrunk} from '../import-trunk.mjs';
import manifest from '../../prism/qwen.json' with {type:'json'};
import reference from '../../prism/trunk.json' with {type:'json'};

const url=new URL('../../src/prism/trunk.mjs?residence',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const result=next(path,ctx);
  if(path!==url.href)return result;
  let source=Buffer.from(result.source).toString();
  function insert(key,value){
    assert.equal(source.split(key).length,2);
    source=source.replace(key,()=>value);
  }
  insert('operands},read,contraction){','operands},read,contraction,observe){');
  insert('layout.push({prefix','observe(graph.program,weights);\n    layout.push({prefix');
  return {...result,source};
}});
const {bindQwenText}=await import(url).finally(()=>hook.deregister());
export async function compile(build){
  const {spec,report}=await importTrunk(build);
  assert.deepEqual(report,reference);
  const reads=[];
  const graph=bindQwenText(spec,()=>assert.fail('Unexpected operand read'),undefined,
    (program,weights)=>reads.push(...uses(program,weights)));
  assert.equal(graph.greedy.binding,reference.greedy);
  const result=demand(spec.operands,reads,manifest.shards,new Set(graph.deferred));
  assert.equal(result.operands,reference.operands);
  return result;
}
if(import.meta.main){
  const [build,out]=process.argv.slice(2);
  const result=await compile(build);
  writeFileSync(out,JSON.stringify(result,null,2)+'\n');
  console.log(result.counts,result.parts.map(p=>p.ranges.length));
}

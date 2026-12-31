// Reuse the entire authenticated row, lifetime, restart and execution
// graph. Only the immediate predecessor and candidate artifact move.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import '../rows/verify.mjs';

const parent='prism/rows';
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const source=name=>identity(readFileSync(name,'utf8'));
const url=new URL('../rows/verify.mjs?dependencies',import.meta.url);
const hook=registerHooks({load(path,context,next){
  const result=next(path,context);
  if(path!==url.href)return result;
  let code=Buffer.from(result.source).toString();
  function bind(key,value){
    assert.equal(code.split(key).length,2,key);
    code=code.replace(key,()=>value);
  }
  bind('verify.mjs?rows','verify.mjs?live-input');
  bind("import {verify as previous} from './verify.mjs';","import {verify as previous} from '../rows/verify.mjs';");
  bind('"const parent=\'prism/witness\';"','"const parent=\'prism/rows\';"');
  bind("const control=read(dir,'control'),joined=read(dir,'joined');",
       "const control=read('prism/rows','control'),joined=read(dir,'reads');");
  return {...result,source:code};
}});
const {plan:inherited}=await import(url).finally(()=>hook.deregister());

export function compare(before,after,branches,build){
  const reference=read(parent,'branches');
  const expected=[reference.root,...reference.independent];
  const total=[];
  for(const trial of [before,after]){
    const origin=trial===before?read(parent,'result').build:build;
    for(const key of ['modelKappa','weights','executableSha256'])assert.equal(trial[key],origin[key]);
    for(const key of ['elapsedMs','readyMs'])assert(Number.isFinite(trial[key])&&trial[key]>0);
    const rows=[trial.root,...trial.joined];
    assert.equal(rows.length,expected.length);
    assert.equal(trial.admitted,rows.length);
    const consumers=trial.joined.length;
    assert.equal(trial.parallel,trial===before?rows.length:consumers);
    assert.equal(trial.waiting,trial===before?0:consumers);
    let work=0;
    for(const [i,row] of rows.entries()){
      const independent=i?branches.independent[i-1]:branches.root;
      for(const key of ['input','visible','score']){
        assert.equal(row[key],expected[i][key]);
        assert.equal(row[key],independent[key]);
      }
      assert.equal(row.cached,i&&trial===after?trial.root.fresh:0);
      assert.equal(row.fresh+row.cached,expected[i].fresh);
      assert(row.ms>0&&row.ms<=trial.elapsedMs&&row.prefill>0);
      work+=row.fresh;
    }
    total.push(work);
  }
  return {total,avoided:total[0]-total[1],elapsedMs:[before.elapsedMs,after.elapsedMs]};
}
export async function plan(dir,file){
  const graph=await inherited(dir,file);
  function bind(id,value,...requires){
    graph.steps.push({id,payloadKappa:identity(value),requires});
    return id;
  }
  const relation=read(dir,'relations');
  assert.deepEqual(relation,{counts:{a:1,match:1,second:1,changed:1,invalid:1,cancel:1},
    evidence:[['changed',0],['match',2],['second',2]],withdrawn:true});
  const law=bind('input-proof',[relation,source('src/prism/input-dependency.mjs'),
    ...['build.sh','prepare.mjs','parent.mjs','materialize.mjs','check.mjs','trial.mjs',
      'qualify.sh','verify.mjs'].map(name=>source('tools/dependencies/'+name))],
    'numerical-sharing','physical-lifetimes');
  const before=read(dir,'before'),after=read(dir,'after');
  const cost=compare(before,after,read(dir,'branches'),read(dir,'result').build);
  const baseline=bind('unresolved-input',before,'linux-publication');
  const root=bind('active-predecessor',after.root,law,'numerical-root');
  const successors=after.joined.map((row,i)=>bind('active-branch-'+i,row,root,'score-match-'+i));
  bind('active-delivery',[cost,after],baseline,...successors);
  return graph;
}
export async function verify(dir){
  return check(await plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action,file]=process.argv.slice(2);
  if(action==='issue'){
    assert(file);
    writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir,file)));
  }
  console.log(await verify(dir));
}

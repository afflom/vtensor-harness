export {activity} from '../borrow/verify.mjs';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {plan as inherited} from './inherit.mjs';
import {verify as factors} from '../factors/verify.mjs';

const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
export async function plan(dir,file){
  const graph=await inherited(dir,file);
  const files=['edge.mjs','provider.mjs','bind.mjs','build.sh','prepare.mjs','materialize.mjs',
    'upgrade.mjs','inherit.mjs','qualify.sh','verify.mjs'].map(name=>'tools/scope/'+name);
  const input=files.map(path=>[path,identity(readFileSync(path,'utf8'))]);
  const index=read(dir,'index');
  const schedule=read(dir,'emission').validation.prismModel.facets.desiredState.execution.schedule;
  graph.steps.push({id:'index-execution',requires:['linux-publication','native-lanes'],
    payloadKappa:identity([await factors('prism/factors'),index,input])});
  graph.steps.push({id:'continuation-consumer',requires:['index-execution','borrowed-activations','restart'],
    payloadKappa:identity(schedule.borrow)});
  return graph;
}
export async function verify(dir){
  return check(await plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action,file]=process.argv.slice(2);
  if(action==='issue'){
    if(!file)throw Error('Missing native binary');
    writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir,file)));
  }
  console.log(await verify(dir));
}

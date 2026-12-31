// The same plan supplies the archive writer and the linked provider frame.
// Member identity is independent of archive order, timestamps and deflation.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const harness=resolve(process.env.HARNESS||fileURLToPath(new URL('../../../',import.meta.url)));
const {compileIntent,identity}=await import(join(harness,'src/prism/intent.mjs'));

export function packagePlan({root,members,uses}) {
  const bindings=Object.create(null), nodes=[], names=new Map();
  const member=name=>'member/'+name;
  const dependency=name=>'require/'+name;
  const keys=Object.keys(members).sort();
  assert(Object.hasOwn(uses,root));
  assert.deepEqual(Object.keys(uses).sort(),keys.filter(k=>k.endsWith('.py')));
  for(const name of keys) {
    assert(name && !/[\\/\0]/.test(name) && name!=='.' && name!=='..');
    const value=members[name];
    assert(Number.isSafeInteger(value.bytes)&&value.bytes>=0);
    assert.deepEqual(Object.keys(value).sort(),['bytes',Object.hasOwn(value,'kappa')?'kappa':'sha256']);
    if(Object.hasOwn(value,'kappa'))assert.match(value.kappa,/^blake3:[a-f0-9]{64}$/);
    else assert.match(value.sha256,/^[a-f0-9]{64}$/);
    const key=identity(value);
    bindings[key]=key;
    const semantics=identity(['archive coordinate',name]);
    names.set(semantics,name);
    nodes.push({id:member(name),operation:'supply',semantics,inputs:[key]});
  }
  for(const [name,children] of Object.entries(uses)){
    const inputs=[member(name)];
    for(const child of children){
      assert(Object.hasOwn(members,child),'missing package dependency');
      inputs.push(Object.hasOwn(uses,child)?dependency(child):member(child));
    }
    nodes.push({id:dependency(name),operation:'bind',semantics:identity('ordered imports and reads'),inputs});
  }
  const graph=compileIntent({nodes,outputs:[dependency(root)]},bindings,identity('Python archive'));
  const order=graph.steps.filter(s=>s.operation==='supply').map(s=>names.get(s.semantics));
  assert.deepEqual([...order].sort(),keys,'unrequested package member');
  return {order,graph};
}

if(import.meta.main) {
  const {graph,order}=packagePlan(JSON.parse(readFileSync(0)));
  console.log(JSON.stringify({key:graph.key,order}));
}

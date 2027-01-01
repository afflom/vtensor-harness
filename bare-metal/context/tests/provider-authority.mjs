// Reconcile the provider's live reads with the open execution obligations.
// The verified image owner grants fetch and immutable reads to the verifier.
// Guest execution is always governed by the actual proof program.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {identity} from '../../../src/prism/intent.mjs';
import {resolveProofs} from '../../../prism/obligations/resolution.mjs';

const read=file=>JSON.parse(readFileSync(file));
function ownerOf(b){
  const ordered=(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v;
  const {limit,stack}=b.realization;
  const contract=[b.image,b.machine,b.mappings,b.launches,b.control,limit,stack,b.finite.abi];
  const encoded=JSON.stringify(contract,ordered).replace(/[\u007f-\uffff]/g,
    c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  return createHash('sha256').update(encoded).digest('hex');
}
const [directory,program]=process.argv.slice(2);
const {keys,rows,plan}=read(program);
const {programs,summary}=read(join(directory,'completion.json'));
const linked=read(join(directory,'linked-proofs.json'));
const arithmetic=read(join(directory,'arithmetic.json'));
assert.equal(linked.scope,summary.scope);
assert.equal(linked.baseline,summary.missing);
assert.equal(arithmetic.program.program,plan.program);
assert.deepEqual(resolveProofs(rows),plan);
assert.equal(rows.length,keys.length);
const positions=new Map(keys.map((key,i)=>[JSON.stringify(key),i]));
assert.equal(positions.size,keys.length);
const missing=new Set(plan.residual);
const lookup=(kind,coord)=>positions.get(JSON.stringify([kind,coord]));
const unresolved=(kind,coord)=>{
  const i=lookup(kind,coord);
  return i!==undefined&&missing.has(i);
};
function support(i){
  const ref=plan.references[i];
  assert.notEqual(ref,null,'unranked authority dependency');
  return plan.supports[ref];
}

const owners={},requested=new Set(),terms=new Set();
const add=(s,kind,key)=>{
  if(unresolved(kind,key)){
    const i=lookup(kind,key);
    for(const p of support(i))s.add(p);
  }
};
for(const [name,b] of Object.entries(programs)){
  const facts=linked.images[name],{lifetime,entry,replies}=facts;
  assert.equal(facts.image,b.image);
  assert.equal(entry,b.finite.entry);
  assert.equal(lifetime.owner,ownerOf(b));
  assert(!terms.has(lifetime.owner));
  terms.add(lifetime.owner);
  const sites=b.trace.paths.map(p=>p.caller.site);
  assert.deepEqual(replies.map(([pc])=>pc),sites);
  assert.deepEqual(facts.callers,b.trace.paths.map(p=>p.caller));
  assert.deepEqual(facts.launches.map(([,a,t])=>[a,t]).sort(([a],[b])=>a-b),b.launches);
  const uses={RE:b.regions.length,'RE bytes':b.text.reduce((n,s)=>n+s.length/2,0),
    R:1,'R bytes':b.finite.data.length/2};
  const rights=b.mappings.filter(r=>r[2]==='R');
  assert.deepEqual(facts.initial.map(([pc])=>pc),sites);
  for(const [i,[,yes,no]] of replies.entries()){
    for(const trace of [facts.initial[i][1],...yes.lookups,...no.lookups])for(const [,,at,width] of trace){
      assert.equal(rights.filter(([start,,,used])=>start<=at&&at+width<=start+used).length,1);
      uses.R++;
      uses['R bytes']+=width;
    }
  }
  assert.deepEqual(uses,lifetime.uses);
  const premises=new Set();
  add(premises,'entry and exception authority',name);
  add(premises,'finite backing lifetime',[name,entry]);
  for(const pc of sites)add(premises,'state continuity',[name,pc]);
  const application=lookup('transition application',name);
  const actual=new Set(application===undefined?[]:support(application));
  for(const p of premises)assert(actual.has(p),'omitted physical prerequisite');
  for(const p of actual)requested.add(p);
  const physical=identity([lifetime.owner,facts.authority,facts.application,facts.launches,
    b.mappings,b.realization.limit,b.realization.stack,b.trace.reads]);
  const calls=replies.map(([site,yes,no],i)=>identity([physical,b.trace.paths[i],facts.initial[i],yes,no,
    unresolved('state continuity',[name,site])]));
  const settlement=identity([physical,lifetime,calls]);
  owners[name]={physical,settlement,uses,sites:sites.length,
    dependencies:[...actual].sort((a,b)=>a-b).map(i=>rows[i].claim),
    applicationOpen:unresolved('transition application',name)};
}
// Count consequences independently by forward propagation. Never import
// the hypothetical closure as a proof, grant, seed or authorization.
const live=new Set(rows.keys());
for(const i of missing)live.delete(i);
const granted=new Set([...live,...requested]);
for(const i of plan.order)if(rows[i].deps?.every(p=>granted.has(p)))granted.add(i);
let transitions=0,consequences=0;
for(const i of missing){
  const conditional=plan.references[i]!==null&&support(i).every(p=>requested.has(p));
  assert.equal(conditional,granted.has(i));
  if(conditional&&!requested.has(i)){
    consequences++;
    if(keys[i][0]==='physical transition')transitions++;
  }
}
assert.equal(missing.size,arithmetic.outstanding);
assert.equal(Object.values(owners).filter(o=>o.applicationOpen).length,
  summary.counts['transition application'].open);
assert.equal(Object.keys(owners).length,summary.images);
assert.equal(Object.values(owners).reduce((n,o)=>n+o.sites,0),
  summary.counts['state continuity'].required);
const scope=identity([summary.scope,plan.program,owners]);
console.log(JSON.stringify({scope,owners,open:missing.size,
  conditional:{inputs:requested.size,consequences,transitions}},null,2));

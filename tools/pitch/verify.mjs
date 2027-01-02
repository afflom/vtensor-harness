import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {coordinate,relation} from '../../prism/obligations/pitch.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {verifyPins} from '../pins/sample.mjs';
import {mount,order,resolve} from './prices.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import previous from '../../prism/volume/equivalence.json' with {type:'json'};
import reference from '../../prism/volume/lifecycle.json' with {type:'json'};
const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export function collect(dir){
  function packet(folder,key){
    const get=k=>read(join(dir,folder),k);
    assert.deepEqual(get('pin'),pin);
    const part={[key]:get(key),stage:get(key+'-mount')};
    if(key==='stream')part.clocks=get('clocks');
    return part;
  }
  return {lifecycle:packet('lifecycle','lifecycle'),withdraw:packet('withdraw','withdraw'),
    damage:packet('damage','damage'),rows:order().map((_,i)=>packet('stream-'+(i+1),'stream'))};
}

export function validate(proof){
  const {lifecycle:sample}=proof.lifecycle;
  const {withdraw}=proof.withdraw;
  const {damage}=proof.damage;
  for(const key of ['lifecycle','withdraw','damage'])mount(proof[key].stage);
  for(const key of ['wasmSha256','headers','equations','weights'])assert.deepEqual(sample[key],reference[key]);
  assert.equal(sample.worker.modelKappa,reference.worker.modelKappa);
  assert.notEqual(sample.worker.workerSha256,reference.worker.workerSha256);
  assert.deepEqual(Object.keys(sample.runs),Object.keys(reference.runs));
  for(const [key,r] of Object.entries(sample.runs)){
    const original=reference.runs[key];
    for(const name of ['scores','operands','usage'])assert.deepEqual(r[name],original[name]);
    for(const name of ['transportColumns','routeMacs'])assert.equal(r.pins[name],original.pins[name]);
    assert.equal(r.unconfirmed,0);
    assert.equal(r.pins.openedViews,r.leafReads);
    assert.equal(r.pins.openedBytes,r.localBytes);
    assert.equal(r.pins.issuedBytes,r.pins.joinedBytes+r.pins.withdrawnBytes);
    verifyPins(r.pins);
  }
  assert.equal(sample.runs.repeat.sourceBytes,0);
  assert.equal(withdraw.aborted,true);
  assert.equal(withdraw.outcome,'cancelled');
  assert.equal(withdraw.queued,'AbortError');
  assert.deepEqual(withdraw.worker,sample.worker);
  assert.equal(withdraw.wasmSha256,sample.wasmSha256);
  for(const row of [withdraw.withdrawn,withdraw.survivor]){
    verifyPins(row);
    assert(row.operandPins>0);
  }
  for(const key of ['scores','usage'])assert.deepEqual(withdraw[key],reference.runs.cold[key]);
  assert.deepEqual(damage,read('prism/volume','damage'));
  return resolve(proof.rows,sample.worker);
}

export async function plan(proof){
  const selection=validate(proof);
  const {generate}=await import('./site.mjs');
  const {compiled,binding,volume,shards,next}=await generate();
  assert.deepEqual(binding,proof.lifecycle.lifecycle.binding);
  const files=['src/prism/physical-view.mjs','prism/obligations/pitch.mjs','prism/obligations/support.mjs',
    'src/prism/volume.mjs','tools/volume/probe.mjs','tools/probe-browser.mjs',
    'tools/settle/lower.mjs','tools/ready/lower.mjs','tools/column-domain/resolve.mjs',
    'tools/column-domain/settle.mjs','bare-metal/context/system/algebra.mjs',
    'test/browser-pitch.test.mjs','test/browser-pitch-receipt.test.mjs',
    ...['clock.mjs','lower.mjs','site.mjs','prices.mjs','compare.sh','qualify.sh','probe.mjs','verify.mjs'].map(k=>'tools/pitch/'+k)];
  const sources=files.map(path=>[path,identity(readFileSync(path,'utf8'))]);
  const steps=[];
  function add(id,requires,value){steps.push({id,requires,payloadKappa:identity(value)});}
  add('source',[],{previous,reference,pin,sources});
  add('placement',['source'],{relation:relation(),coordinate:coordinate()});
  add('provider',['placement'],{worker:proof.lifecycle.lifecycle.worker,binding,
    sources:[...Object.values(compiled),volume,shards,next].map(code=>identity(code))});
  add('lifecycle',['provider'],proof.lifecycle);
  add('integrity',['provider'],proof.damage);
  add('withdraw',['provider'],proof.withdraw);
  add('streams',['provider'],proof.rows);
  add('comparison',['streams','withdraw','lifecycle','integrity'],selection);
  return {selection,graph:{action:'create',initialCredits:previous.checkpoint.credits,steps}};
}
export async function replay(dir){
  const {selection,graph}=await plan(read(dir,'evidence'));
  assert.deepEqual(graph,read(dir,'graph'));
  assert.deepEqual(selection,read(dir,'selection'));
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='prepare'){
    const proof=collect(dir),{selection,graph}=await plan(proof);
    for(const [key,value] of Object.entries({evidence:proof,selection,graph}))writeRecord(join(dir,key+'.json'),value);
  }else if(action==='issue'){
    const {graph}=await plan(read(dir,'evidence'));
    writeRecord(join(dir,'equivalence.json'),await issue(graph));
  }else console.log(await replay(dir));
}

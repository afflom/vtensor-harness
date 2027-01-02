import assert from 'node:assert/strict';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {traffic} from '../../prism/obligations/traffic.mjs';
import {graph,sources,read} from '../headers/verify.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {program} from './project.mjs';
import {inspect as offline} from '../package-source/verify.mjs';
import {binding} from './seal.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};
import delivery from '../../prism/image-grant/delivery.json' with {type:'json'};
import trace from '../../prism/incidence/trace.json' with {type:'json'};
import map from '../../prism/incidence/map.json' with {type:'json'};
import control from '../../prism/volume/stream.json' with {type:'json'};

const natural=n=>Number.isSafeInteger(n)&&n>=0;
const finite=n=>Number.isFinite(n)&&n>=0;
export function inspect(r){
  const {stream,counts,ledger,work,first,rest,whole,page}=r;
  assert.equal(r.route,identity(trace.rows.map(g=>g.map(([id])=>id))));
  assert.equal(r.map,identity(map));
  assert.equal(r.placement,program.key);
  assert.equal(r.traffic,traffic().key);
  assert.deepEqual(ledger,traffic().resolve({...counts,sourceBytes:stream.sourceBytes,localAddressHits:ledger.rereads}));
  for(const k of ['worker','wasmSha256','request','text','usage'])assert.deepEqual(stream[k],control[k]);
  assert(stream.firstMs>0&&stream.firstMs<=stream.totalMs&&finite(stream.totalMs));
  assert.equal(stream.usage.cached,0);
  assert.equal(stream.localBytes,counts.localBytes);
  assert.equal(stream.transportPeakBytes,counts.transportPeakBytes);
  assert.equal(r.observationMs.length,3);
  assert(r.observationMs.every(finite)&&natural(page)&&page>0);
  for(const k of ['routeMacs','transportColumns','transportProducts','localUniqueBytes','proofJobs'])
    assert.equal(counts[k],trace.counts[k]);
  assert(Object.values(work).every(natural)&&Object.values(counts).every(natural));
  assert.equal(work.operandPins,work.operandDrains);
  for(const k of ['transportWaitMicros','hashMicros','operandPlaceMicros'])assert.equal(work[k],counts[k]);
  assert(counts.poolPeakBytes<=counts.poolCapacityBytes&&counts.transportPeakBytes<=counts.transportReservedBytes);
  for(const phase of [first,rest,whole]){
    for(const p of [phase.image,phase.demand,phase.proof,phase.restore]){
      assert(Object.values(p).every(natural));
      assert.equal(p.retained+p.lost+p.arrived+p.absent,p.bytes);
      assert(p.bytes<=p.pages*page&&p.pages<=phase.image.pages);
    }
    assert.equal(phase.image.bytes,pin.volume.size);
    assert.equal(phase.image.pages,Math.ceil(pin.volume.size/page));
    assert.equal(phase.proof.bytes+phase.repeatedBytes,phase.readerBytes);
    assert(phase.restore.bytes<=phase.repeatedBytes);
    for(const k of ['retained','lost','arrived','absent']){
      const total=phase.demand[k];
      assert(total<=phase.image[k]&&total<=phase.proof[k]+phase.restore[k]);
      assert(total>=Math.max(phase.proof[k],phase.restore[k]));
    }
    assert(Object.values(phase.cpuSeconds).every(finite)&&Object.values(phase.pressureMicros).every(natural));
  }
  for(const k of ['readBytes','readChars','groups','visits','readerBytes','repeatedBytes']){
    assert(natural(first[k])&&natural(rest[k]));
    assert.equal(first[k]+rest[k],whole[k]);
  }
  for(const k of Object.keys(whole.pressureMicros))assert.equal(first.pressureMicros[k]+rest.pressureMicros[k],whole.pressureMicros[k]);
  const before=p=>p.retained+p.lost,after=p=>p.retained+p.arrived;
  assert.equal(before(first.image),before(whole.image));
  assert.equal(after(first.image),before(rest.image));
  assert.equal(after(rest.image),after(whole.image));
  assert.equal(whole.groups,trace.rows.length);
  assert.equal(whole.visits,counts.leafReads);
  assert.equal(whole.readerBytes,counts.localBytes);
  assert.equal(whole.repeatedBytes,ledger.rereadBytes);
  assert.equal(whole.demand.bytes,counts.localUniqueBytes);
  assert.deepEqual(whole.demand,whole.proof);
}

export async function verify(dir,action){
  const physical=read(dir,'physical'),archive=read(dir,'archive');
  const {result,sha256,...extent}=physical;
  assert.deepEqual(extent,binding(pin,model));
  const {key,program:app,application,...certificate}=delivery;
  assert.deepEqual(result,certificate);
  assert.equal(archive.application,application);
  assert.equal(archive.placement,extent.key);
  assert.equal(archive.operandBytes,extent.end-extent.start);
  assert(archive.bytes>result.fileBytes&&natural(archive.bytes)&&natural(archive.files)&&archive.files>0);
  for(const hash of [sha256,archive.sha256])assert.match(hash,/^[a-f0-9]{64}$/);
  const local=read(dir,'local');
  offline(local);
  assert.deepEqual(local.certificate,result.certificate);
  const first=read(dir,'first'),second=read(dir,'second');
  inspect(first);inspect(second);
  const code=sources(['prism/obligations/backing.mjs','prism/obligations/traffic.mjs','prism/obligations/volume.mjs',
    'tools/image/transfer.mjs','tools/image/check.mjs','tools/image/pack.mjs','tools/image/encode.mjs',
    'tools/incidence/compile.mjs','tools/image/offline.mjs','tools/package-source/chat.mjs','test/browser-backing.test.mjs',
    ...['seal.mjs','archive.mjs','archive.py','stream.sh','capture.mjs','observe.mjs','pages.py',
      'project.mjs','qualify.sh','verify.mjs'].map(file=>'tools/backing/'+file)]);
  const plan=graph([
    ['release',[],{key,app,application,pin,code}],
    ['operands',['release'],physical],
    ['archive',['operands'],archive],
    ['offline',['operands'],local],
    ['placement',['operands'],{key:program.key,route:first.route,map:first.map}],
    ['initial',['placement'],first],
    ['reopen',['placement','initial'],second],
    ['compare',['initial','reopen'],{request:control.request,work:trace.counts.routeMacs}]
  ]);
  if(action==='issue')writeRecord(join(dir,'equivalence.json'),await issue(plan));
  return check(plan,read(dir,'equivalence'));
}
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));

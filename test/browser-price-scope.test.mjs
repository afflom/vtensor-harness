import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {identity} from '../src/prism/intent.mjs';
import {admitted} from '../tools/prices/demand.mjs';
import {lower} from '../tools/acquired/lower.mjs';
import {resolve,scope} from '../tools/price-scope/lower.mjs';
import {meter,names,work} from '../tools/price-scope/meter.mjs';
import {report} from '../tools/price-scope/report.mjs';
import emission from '../prism/column-domain/emission.json' with {type:'json'};

test('only the immutable rate is shared over the missing consumer axis',()=>{
  const {code,proof}=resolve();
  const {plan,demand}=lower().proof;
  const {ports,roots}=demand.manifest;
  const partition=scope(demand,emission);
  assert.deepEqual(proof.scope,partition);
  assert.deepEqual(ports[partition.shared].axes,[...partition.owner,...partition.alternatives]);
  for(const slot of partition.private)
    assert.deepEqual(ports[slot].axes,[...ports[partition.shared].axes,...partition.sharedOver]);
  assert.deepEqual([...partition.owner,...partition.sharedOver],roots[0].write);
  assert.equal(proof.evaluations,plan.programs.length+plan.rank.length);
  assert(!code.includes('prism_counts'));
  assert.equal(meter().proof.source,identity(code));
  assert.throws(()=>resolve(admitted().replace('agree();','')));
  for(const slot of ports.map(p=>p.slot)){
    const changed=structuredClone(demand.manifest);
    changed.ports[slot].axes=slot===partition.shared?ports[partition.private[0]].axes:ports[partition.shared].axes;
    assert.throws(()=>scope({key:identity(changed),manifest:changed},emission));
  }
});

test('concurrent arrivals retain private numerical results and fail closed on disagreement',()=>{
  const dir=mkdtempSync(join(tmpdir(),'admission-'));
  try{
    const fixture=readFileSync('tools/prices/check.cpp','utf8')
      .replace(/^ +assert\(prism_quote_observation.*\n/gm,'');
    const index=k=>{const i=names.indexOf(k);assert(i>=0);return 'prism_dispatch_observation('+i+')';};
    const counters=[
      ['    release.set_value();','bindings',2],
      ['    release.set_value();','publications',0],
      ['    release.set_value();','pending',1],
      ['    tile(12);','publications',1],
      ['    directTime=20;','publications',1],
      ['    double bad','publications',2]
    ];
    for(const [mode,code] of Object.entries({qualified:resolve().code,observer:meter().code})){
      let check=fixture;
      if(mode==='observer')for(const [anchor,key,value] of counters){
        assert.equal(check.split(anchor).length,2);
        check=check.replace(anchor,'    assert('+index(key)+'=='+value+');\n'+anchor);
      }
      writeFileSync(join(dir,'prices.inc'),code);
      writeFileSync(join(dir,'check.cpp'),check);
      const exe=join(dir,mode);
      execFileSync('g++',['-std=c++17','-pthread',join(dir,'check.cpp'),'-o',exe]);
      execFileSync(exe);
    }
  }finally{rmSync(dir,{recursive:true,force:true});}
});

const dir='prism/price-scope';

test('the observer partitions demanded work and counts one price per provider geometry',()=>{
  const row=JSON.parse(readFileSync(join(dir,'exposure.json')));
  const measured=work(row);
  const change=overrides=>({...row,support:{...row.support,...overrides}});
  const {publications,bindings}=measured.acquisition;
  assert.equal(measured.executedProducts,row.pins.routeMacs+measured.replayedProducts);
  assert.throws(()=>work(change({publications:publications+1})));
  assert.throws(()=>work(change({bindings:bindings+row.workers*publications})));
  assert.throws(()=>work(change({bindingProducts:measured.pricedProducts-1})));
  assert.throws(()=>work(change({pending:-1})));
  assert.throws(()=>work(change({missing:0})));
});

test('the verified comparison and provider decision reproduce the release report',()=>{
  assert.equal(report(dir),readFileSync(join(dir,'README.md'),'utf8'));
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {publicVerify} from '../tools/grid-step/verify.mjs';
import {price} from '../tools/affine-dot/prices.mjs';
import {validate} from '../tools/visit-price/receipt.mjs';
import {check} from '../tools/qualify-flows.mjs';
import {identity} from '../src/prism/intent.mjs';
import record from '../prism/grid-step/equivalence.json' with {type:'json'};
import graph from '../prism/grid-step/graph.json' with {type:'json'};
import prices from '../prism/grid-step/prices.json' with {type:'json'};

test('published browser prices independently recover the sealed release decision',()=>{
  assert.equal(publicVerify('prism/grid-step'),record.checkpoint.checkpointKappa);
  const changed=structuredClone(graph);
  const delivery=changed.steps.find(s=>s.id==='delivery');
  const copy=structuredClone(prices);
  const first=copy.independent.prefill[0];
  first.sourceBytes++;
  assert.equal(price(copy).selected,price(prices).selected);
  delivery.payloadKappa=identity({prices:copy,...price(copy)});
  assert.throws(()=>check(validate(changed),record));
  delete first.routeCoefficients;
  assert.throws(()=>price(copy));
});
test('launch reuse and unauthorized module substitutions invalidate the price comparison',()=>{
  const copy=structuredClone(prices);
  const trial=copy.independent.generation[0];
  trial.module='unknown';
  assert.throws(()=>price(copy));
  copy.independent.generation[0]=copy.initial.generation[0];
  assert.throws(()=>price(copy),/Repeated launch/);
});

import {mkdtempSync,copyFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import producer from '../prism/grid-step/producer.json' with {type:'json'};
import intake from '../prism/grid-step/intake.json' with {type:'json'};

test('a different producer observation or admission site cannot inherit a sealed price',()=>{
  const dir=mkdtempSync(join(tmpdir(),'grid-step-'));
  const save=(name,value)=>writeFileSync(join(dir,name+'.json'),JSON.stringify(value));
  try{
    for(const name of ['graph','equivalence','protocol','protocol-graph','prices'])
      copyFileSync('prism/grid-step/'+name+'.json',join(dir,name+'.json'));
    save('intake',intake);
    save('producer',producer);
    assert.equal(publicVerify(dir),record.checkpoint.checkpointKappa);
    const altered=structuredClone(producer);
    altered[1].linked=identity('other');
    save('producer',altered);
    assert.throws(()=>publicVerify(dir));
    save('producer',producer);
    save('intake',{...intake,sites:intake.sites+1});
    assert.throws(()=>publicVerify(dir));
  }finally{rmSync(dir,{recursive:true,force:true});}
});

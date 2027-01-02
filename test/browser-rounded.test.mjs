import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {certificate,nearest} from '../prism/obligations/rounded.mjs';
import {lower} from '../tools/rounded/lower.mjs';
import {instance,evidence} from '../tools/rounded/oracle.mjs';
import {linked,verify} from '../tools/rounded/verify.mjs';
const dir='prism/rounded',read=name=>JSON.parse(readFileSync(dir+'/'+name+'.json'));

function rounded(n,c){
  const t=n+c.bias;
  const q=(((t>>c.shift)*c.multiplier)>>c.power);
  return q-BigInt(q*c.divisor===t&&(q&1n)!==0n);
}

test('every stage admits the biased product, exact quotient and both midpoint orientations',()=>{
  const {proof}=lower();
  const limit=1n<<64n;
  assert(BigInt(proof.bound)>=(1n<<32n)&&BigInt(proof.bound)<limit);
  for(const record of proof.stages){
    const c=Object.fromEntries(Object.entries(record).map(([k,v])=>[k,BigInt(v)]));
    assert.deepEqual(certificate(c.maximum,c.divisor,64n),c);
    const {divisor:d,maximum:n}=c;
    assert(c.high*c.multiplier<limit);
    assert(c.high*c.error<1n<<c.power);
    const max=n/d;
    for(const i of [0n,1n,max-1n,max]){
      for(const r of [0n,d/2n-1n,d/2n,d/2n+1n,d-1n]){
        const x=i*d+r;
        if(x>=0n&&x<=n)assert.equal(rounded(x,c),nearest(x,d));
      }
    }
    assert.equal(rounded(n,c),nearest(n,d));
  }
});

test('bad widths, odd divisors, overflows and changed laws cannot emit a program',()=>{
  for(const args of [[0n,2n,0n],[0n,0n,8n],[1n,3n,8n],[-1n,2n,8n],[255n,2n,8n],[250n,6n,8n]])
    assert.throws(()=>certificate(...args));
  const source=readFileSync('prism/products/ops.rs','utf8');
  assert.throws(()=>lower(source.replace('term * UNIT','term + UNIT')));
  assert.throws(()=>lower(source,''));
});

test('wasm32 checks signed extremes, exponent transitions, subnormals and rejected values',async()=>{
  const {compare,fixture}=await instance();
  const sample=evidence();
  assert.equal(fixture,sample.fixture);
  assert.deepEqual(read('oracle'),{...sample,checked:2**sample.bits});
  const split=2**(sample.bits/2);
  for(let high=0;high<split;high++){
    const start=high*split;
    compare(start,start+1);
    compare(start+split-1,start+split-1);
  }
});

test('the linked calls retain both gate views with the same bits and remove recurrence division',()=>{
  const sample=read('linked');
  linked(sample);
  const changed=structuredClone(sample);
  changed.rows[0].digest='0'.repeat(changed.rows[0].digest.length);
  assert.throws(()=>linked(changed));
  sample.modules[1].exp.loops++;
  assert.throws(()=>linked(sample));
});

test('Prism replays the numerical evidence, activation and ordered release endpoints',async()=>{
  assert.equal(await verify(dir),read('equivalence').checkpoint.checkpointKappa);
});

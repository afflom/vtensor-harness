import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demandHistory} from '../src/prism/demand.mjs';
import {observation} from '../tools/observe-demand.mjs';

test('streaming evidence counts one selection per family, independent of its consumers',()=>{
  const {steps,width,families,totals,predictions,byUses}=observation();
  const {observations:entered,hits:newHits}=totals.entered;
  const {observations:continued,hits:h}=totals.continued;
  assert.equal(entered+continued,(steps-2)*width*families);
  assert.deepEqual([entered,newHits,continued,h],[3553,850,2207,1275]);
  assert.equal(predictions.observations,(steps-1)*width*families);
  assert.equal(predictions.scored,entered+continued);
  assert.ok(predictions.adaptiveError<predictions.pooledError);
  for (const n of [2,3,4,5]) {
    const {entered:a,continued:b}=byUses[n];
    assert.ok(a.hits*b.observations<b.hits*a.observations);
  }
});

test('prediction has no history limit, cuts censored transitions and retains only predictive distinctions',()=>{
  const h=demandHistory();
  for(let i=0;i<512;i++)h.advance('one',['same']);
  assert.equal(h.stats().depth,0);
  assert.equal(h.expected('one','same'),1);
  assert.equal(h.expected('one','never'),null);
  h.cut('one');
  const before=h.stats();
  h.advance('one',['new']);
  assert.deepEqual(h.stats(),before);
  h.advance('two',['separate']);
  assert.deepEqual(h.stats(),before);
  assert.throws(()=>h.advance('one',['new','new']),/Duplicate/);
  for(let i=0;i<512;i++)h.advance('pair',['stable',i]);
  assert.ok(h.stats().depth>0);
  assert.ok(h.expected('pair','stable')>h.expected('pair',511));
  h.reset();
  assert.equal(h.expected('pair','stable'),null);
  assert.equal(h.stats().observations,511+2*511);
});

test('a forecast expires on the next decision and the unresolved tail is censored',()=>{
  const h=demandHistory();
  h.advance('layer',[1]);
  assert.equal(h.summary('layer',1).visits,0);
  h.advance('layer',[1]);
  const prior=h.summary('layer',1);
  assert.equal(prior.visits,1);
  h.advance('layer',[1]);
  assert.equal(prior.current,false);
  h.advance('layer',[0]);
  const last=h.summary('layer',0);
  assert.equal(last.p,2/3);
  assert.equal(last.visits,2);
  h.cut('layer');
  assert.equal(last.current,false);
});

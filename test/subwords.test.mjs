import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {geometry,lower} from '../native/subwords/lower.mjs';
import {plan,prove,verify} from '../tools/subwords/verify.mjs';
import {check} from '../tools/qualify-flows.mjs';

test('signed cells cover the entire binary32 domain with maximal safe span',()=>{
  const layout=geometry();
  const {width,terms,word,precision,exponent,cells,ratio}=layout;
  const {temporaryBytes}=prove(layout);
  assert.equal(temporaryBytes,cells*BigInt64Array.BYTES_PER_ELEMENT);
  const one=(1n<<BigInt(precision))-1n;
  const peak=one*one<<BigInt(width-1);
  const sign=1n<<BigInt(word-1);
  assert(BigInt(terms)*peak<sign && BigInt(terms+1)*peak>=sign);
  for(let e=0;e<=2*exponent;e++){
    const cell=Math.floor(e/width);
    const shift=e%width;
    assert(cell<cells);
    const placed=(one<<BigInt(shift))<<BigInt((cell%ratio)*width);
    assert.equal(placed,one<<BigInt(e%word));
  }
  for(const key of ['terms','width','word','ratio','cells','exponent','precision']){
    assert.throws(()=>prove({...layout,[key]:layout[key]+1}));
  }
  assert.throws(()=>lower(Buffer.alloc(0),'',{}),/Unadmitted/);
});

test('the published worker, ordered reduction and edge checks belong to the same execution',()=>{
  const dir='prism/subwords';
  const receipt=JSON.parse(readFileSync(join(dir,'equivalence.json')));
  assert.equal(verify(dir),receipt.checkpoint.checkpointKappa);
  assert.throws(()=>plan(dir,Buffer.alloc(0)));
  for(const key of ['finite-coordinates','full-span-and-cancellation','paired-measurements']){
    const graph=plan(dir);
    const step=graph.steps.find(s=>s.id===key);
    assert(step.requires.length);
    step.requires=[];
    assert.throws(()=>check(graph,receipt));
  }
});

test('reconstructing the provider lowers only after the typed row guards',t=>{
  const tmp=mkdtempSync(join(tmpdir(),'prism-subwords-'));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  const tree=join(tmp,'tree');
  execFileSync(process.execPath,['tools/subwords/materialize.mjs',tree]);
  const script=readFileSync(join(tree,'native/assemble.sh'),'utf8');
  const passes=['equations','stream','lanes','subwords'].map(name=>script.indexOf('native/'+name+'/lower.sh'));
  assert(passes.every((p,i)=>p>=0 && (!i||p>passes[i-1])));
});

import {coordinates} from '../.agents/skills/prism-host-performance/scripts/review.mjs';
import current from '../prism/subwords/numerical.json' with {type:'json'};
test('peer evidence cannot attribute timings to incompatible executable coordinates',()=>{
  assert.deepEqual(coordinates(current).layout,geometry());
  const split=structuredClone(current);
  split.browser.layout.terms++;
  assert.throws(()=>coordinates(split));
  const modified=structuredClone(current);
  modified.browser.reducer=modified.browser.inputReducer;
  assert.throws(()=>coordinates(modified));
});

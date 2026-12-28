import {test} from 'node:test';
import assert from 'node:assert/strict';
import {importMuse} from '../tools/import-muse.mjs';
import {routed} from '../src/prism/qwen.mjs';
import {identity} from '../src/prism/intent.mjs';
import headers from '../prism/muse/headers.json' with {type:'json'};
import receipt from '../prism/muse/architecture.json' with {type:'json'};

const compiled=importMuse(headers);

test('independent Muse import covers every parameter and compiles one template per repeated stack',()=>{
  const {report,contracts}=compiled;
  assert.deepEqual(report,receipt);
  const {templates}=report;
  const extents=headers.files.flatMap(f=>Object.values(f.tensors));
  assert.equal(report.tensors,extents.length);
  assert.equal(report.parameters,headers.files.reduce((n,s)=>n+(s.size-s.headerBytes)/Uint16Array.BYTES_PER_ELEMENT,0));
  assert.equal(templates.reduce((n,p)=>n+p.ports*p.instances,0),report.tensors);
  assert.equal(templates.find(t=>t.name==='decoder').instances,headers.config.text_config.num_hidden_layers);
  assert.equal(templates.find(t=>t.name==='vision').instances,headers.config.vision_config.num_hidden_layers);
  assert.ok(contracts.some(c=>c.plan.some(n=>n.state.length)));
  for(const contract of [...contracts,routed]){
    const kinds=new Set(contract.requirements.map(r=>r.relation));
    assert.deepEqual(kinds,new Set(['mathematical','index','representation','execution']));
  }
  const changed=structuredClone(headers);
  changed.config.text_config.sliding_window++;
  const next=importMuse(changed).report;
  assert.equal(next.definition,report.definition);
  assert.notEqual(next.bindings,report.bindings);
});

test('provider authorization cannot transfer from Qwen or dense-only arithmetic to the complete import',()=>{
  const provider=identity('test verifier subject');
  function witness(requirements){
    const proofs=new Map(requirements.map(({key})=>[key,identity({provider,key})]));
    return {candidate:{provider,evidence:[...proofs].map(([requirement,receipt])=>({requirement,receipt}))},
      verify:(subject,r,id)=>subject===provider&&proofs.get(r.key)===id};
  }
  const qwen=witness(routed.requirements);
  assert.equal(compiled.eligible([qwen.candidate],qwen.verify).length,0);
  const requirements=compiled.contracts.flatMap(c=>c.requirements);
  const arithmetic=witness(requirements.filter(r=>r.relation==='mathematical'));
  assert.equal(compiled.eligible([arithmetic.candidate],arithmetic.verify).length,0);
  const all=witness(requirements);
  assert.equal(compiled.eligible([all.candidate],all.verify).length,1);
  assert.equal(compiled.eligible([all.candidate],()=>false).length,0);
  assert.equal(compiled.eligible([{...all.candidate,provider:identity('other')}],all.verify).length,0);
});

test('missing, misoriented and incompatible operands cannot produce a complete architecture',()=>{
  const first=Object.keys(headers.files[0].tensors)[0];
  for(const corrupt of [
    h=>{delete h.files[0].tensors[first];},
    h=>{h.files[0].tensors[first].shape.reverse();},
    h=>{h.files[0].tensors[first].dtype='F16';},
    h=>{h.config.text_config.num_hidden_layers--;},
    h=>{h.config.vision_config.layer_types[0]='unknown';},
    h=>{h.config.text_config.intermediate_size++;},
  ]){
    const copy=structuredClone(headers);
    corrupt(copy);
    assert.throws(()=>importMuse(copy));
  }
});

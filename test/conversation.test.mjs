import test from 'node:test';
import assert from 'node:assert/strict';
import {conversations} from '../src/prism/conversation.mjs';
import {wireParts} from '../src/host/llama-server.mjs';
import {identity} from '../src/prism/intent.mjs';

const root=identity('weights'),owner=identity('project');
const tool={type:'function',function:{name:'example',parameters:{type:'object',properties:{b:{},a:{}}}}};
const prompt={model:'prism',stream:true,messages:[
  {role:'system',content:'Scope'},
  {role:'user',content:'Chapter α\n'.repeat(10000)+'🌎'},
],tools:[tool],temperature:0};
test('unchanged operands and prefixes remain shared across causal branches and changed requests',()=>{
  const admit=conversations(root);
  const a=admit(prompt,owner);
  const same=admit(structuredClone(prompt),owner,a);
  assert.equal(same.hashed,0);
  assert.equal(same.reused,a.prepared);
  assert.equal(same.head,a.head);
  assert.equal(admit(prompt,identity("another project"),a).hashed,a.hashed);
  const branch=structuredClone(prompt);
  branch.messages.push({role:'assistant',content:'yes'});
  const b=admit(branch,owner);
  assert.equal(b.head.parent,a.head);
  assert.equal(b.ancestor(2),a.head.key);
  assert.equal(b.reused,a.prepared);
  assert.equal(b.tools[0],a.tools[0]);
  assert.equal(b.messages[1],a.messages[1]);
  assert.notEqual(b.demand,a.demand);
  branch.messages[0].content='New';
  const c=admit(branch,owner);
  assert.notEqual(c.head.parent,a.head);
  assert.equal(c.messages[1],a.messages[1]);
  const other=admit(prompt,identity('different'));
  assert.notEqual(other.head,a.head);
  assert.notEqual(other.demand,a.demand);
  assert.equal(other.reused,0);
  assert.equal(conversations(root)(prompt,owner).head.key,a.head.key);
  assert.notEqual(conversations(identity('other'))(prompt,owner).head.key,a.head.key);
  assert.equal(admit({...prompt,temperature:1},owner).head,a.head);
  assert.notEqual(admit({...prompt,temperature:1},owner).demand,a.demand);
});

test('worker wire retains original bytes, schema order and Unicode across a changed sampler',()=>{
  const admit=conversations(root);
  for(const tools of [[],null,undefined,[tool]]){
    const body={...prompt,tools};
    const plan=admit(body,owner);
    body.max_tokens=-1;
    assert.equal(wireParts(body,plan).join(''),JSON.stringify(body));
  }
  const b=structuredClone(prompt);
  b.tools[0].function.parameters.properties={a:{},b:{}};
  assert.notEqual(admit(prompt,owner).template,admit(b,owner).template);
});

test('equivalence ignores named control order and preserves every nested program',()=>{
  const admit=conversations(root);
  const left=admit({...prompt,response_format:{type:'json_schema',schema:{a:1,b:2}}});
  const same=admit({response_format:{type:'json_schema',schema:{a:1,b:2}},...prompt});
  const other=admit({...prompt,response_format:{type:'json_schema',schema:{b:2,a:1}}});
  assert.equal(left.demand,same.demand);
  assert.notEqual(left.demand,other.demand);
});

test('instruction and tool reuse survives changed history without implying token reuse',()=>{
  const admit=conversations(root);
  const a=admit(prompt,owner);
  const follow=structuredClone(prompt);
  follow.messages[1].content='new request';
  const b=admit(follow,owner,a);
  assert.equal(b.common,1);
  assert.ok(b.sameTemplate);
  for(const name of ['instructions','tools']){
    assert.ok(b.segments[name].bytes>0);
    assert.equal(b.segments[name].shared,b.segments[name].bytes);
  }
  assert.equal(b.segments.history.shared,0);
  assert.equal(b.segments.history.bytes,b.prepared);
  assert.equal(admit({...follow,chat_template_kwargs:{enable_thinking:true}},owner,b).common,0);
  const other=admit(follow,'different',b);
  assert.equal(other.common,0);
  assert.equal(other.segments.instructions.shared,0);
});

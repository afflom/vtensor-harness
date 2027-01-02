import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect,validate} from '../tools/package-source/verify.mjs';
import chat from '../prism/package-source/chat.json' with {type:'json'};

test('Pages binds the selected volume, verified loader, delivery and released page grant',async()=>{
  assert(await validate('prism/package-source'));
});
test('a network acquisition or additional stored file invalidates offline delivery',()=>{
  for(const edit of [{modelRequests:1},{offline:false},{external:1},{released:false},
    {storage:{...chat.storage,otherEntries:1}},{visible:''},{certificate:null}])
    assert.throws(()=>inspect({...chat,...edit}));
});

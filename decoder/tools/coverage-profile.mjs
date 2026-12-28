// Rebuild the encoded text obligations separately from the generic GGUF
// profile. Bind this record to the existing three-graph comparison witness.
import assert from 'node:assert/strict';
import {openTrunk} from './import-trunk.mjs';
import {identity} from '../src/prism/intent.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {encodedArithmetic} from '../src/prism/transition.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import baseline from '../prism/shared-provider.json' with {type:'json'};
import text from '../prism/semantic-trunk.json' with {type:'json'};

const files=await openTrunk(process.argv[2],process.availableMemory());
try{
  const {binding,requirements}=bindQwenText(files.spec,()=>assert.fail('Payload read'),encodedArithmetic,nonlinearLaws).greedy;
  assert.equal(binding,text.binding);
  const keys=new Set(baseline.admission.obligations.map(([relation,subject])=>identity({relation,subject})));
  for(const {key} of requirements)assert.ok(keys.has(key));
  assert.ok(keys.has(identity({relation:'binding',subject:binding})));
  console.log(JSON.stringify({binding,requirements:identity(requirements),reference:identity(text),
    profile:identity(files.report),keys:requirements.map(r=>r.key)},null,2));
}finally{files.close();}

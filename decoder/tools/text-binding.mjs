// Carry only identities and obligations into the application. The
// comparison prompts and numerical observations remain in the test suite.
import {identity} from '../src/prism/intent.mjs';
import graph from '../prism/planes-trunk.json' with {type:'json'};
import record from '../prism/readouts.json' with {type:'json'};
import dictionary from '../prism/lexicon.json' with {type:'json'};
const witness=record.qwen.resolve;
const {relation,provider,bindings}=witness;
const {wasm,activation,binding}=graph;
const receipt=identity({lexical:identity(dictionary),numerical:identity(witness)});
console.log(JSON.stringify({relation,provider,bindings,wasm,activation,binding,receipt},null,2));

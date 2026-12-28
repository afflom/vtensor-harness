// Carry only identities and obligations into the application. The
// comparison prompts and numerical observations remain in the test suite.
import {identity} from '../src/prism/intent.mjs';
import graph from '../prism/planes-trunk.json' with {type:'json'};
import record from '../prism/readouts.json' with {type:'json'};
import dictionary from '../prism/lexicon.json' with {type:'json'};
const witness=record.qwen.resolve;
import {runtime} from '../src/prism/decoder-admission.mjs';
import {rowImplementation} from '../src/prism/rows.mjs';
const {relation,bindings}=witness;
import ranks from '../prism/rank-projection.json' with {type:'json'};
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {reductionIdentity} from '../src/prism/contractions.mjs';
const {activation,binding}=graph;
const wasm=kappa(readFileSync('dist/ranked-graph.wasm'));
if(ranks.reductionIdentity!==reductionIdentity||ranks.guests[0].guest!==graph.wasm||
   ranks.guests[1].guest!==wasm)throw Error('Unverified projection witness');
const ranksProof=identity(ranks);
const provider=identity({arithmetic:graph.contraction,runtime,wasm,rowImplementation,activation});
const receipt=identity({provider,lexical:identity(dictionary),numerical:identity(witness),ranksProof});
console.log(JSON.stringify({relation,provider,bindings,wasm,activation,binding,ranksProof,receipt},null,2));

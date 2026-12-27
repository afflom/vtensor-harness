// The Console emits the transition relation and the integer kernel together.
// Bind this once at activation. Neither an address nor an execution receipt
// supplied by a caller confers authority to publish a successor.
import {numericalProvider} from './numerical.mjs';
export {causalState} from './numerical.mjs';
import {computation} from './intent.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import evidence from '../../prism/computation.json' with {type:'json'};
import {address} from './admission.mjs';
import {bindLifecycle} from './execution.mjs';
import {telemetry} from '../telemetry.mjs';

const lifecycle=bindLifecycle(evidence);
const {guest,states,events,modelKappa}=lifecycle;
const {api,authorization}=evidence.prismModel.facets;
const semantics=address({operation:api.operation,operands:api.operands,encoding:api.encoding,
  result:api.result,lanes:api.lanes});
const width=Int32Array.BYTES_PER_ELEMENT;
const word=x=>Number.isInteger(x)&&(x|0)===x;
const packed=bytes=>new DataView(bytes.buffer,bytes.byteOffset,width).getInt32(0,true);
function encode(value) {
  if (!word(value)) throw Error('Invalid integer witness');
  const bytes=new Uint8Array(width);
  new DataView(bytes.buffer).setInt32(0,value,true);
  return bytes;
}
function reference(x,y) {
  const a=new Int8Array(encode(x).buffer),b=new Int8Array(encode(y).buffer);
  return a.reduce((sum,v,i)=>sum+v*b[i],0);
}

export const tensorContract=Object.freeze({modelKappa,operation:api.operation,
  representation:authorization.representations[0],semantics});
if (api.lanes!==width || !authorization.operations.includes(api.operation))
  throw Error('Incompatible tensor contract');
export const localSurface=address({modelKappa,guest:evidence.wasm.blake3,execution:'local-wasm'});
export const consoleSurface=address({modelKappa,guest:evidence.wasm.blake3,
  execution:evidence.runs[0].runtime,transport:api.transport});
export function localDot(x,y) {
  if (!word(x)||!word(y)) throw Error('Invalid packed tensor');
  return guest.kappa_eval(x,y);
}

// A captured Console witness is eligible only for its actual input pair.
// It never authorizes a network request or a different operation.
export function consoleDot(x,y) {
  const run=evidence.runs.find(({executionResult:r})=>r.state===states.Running &&
    r.event===events.witness && r.x===x && r.y===y);
  if (!run || run.status!=='executed' || run.modelKappa!==modelKappa ||
      run.wasmBlake3!==evidence.wasm.blake3 || run.executionResult.nextState!==states.Witnessed)
    throw Error('No matching Console witness');
  return run.executionResult.kappaEval;
}

export function computationOf(operands,prior) {
  if (!isLabel(6,prior) || !Array.isArray(operands) || operands.length!==api.operands.length ||
      !operands.every(b=>b instanceof Uint8Array && b.length===width))
    throw Error('Invalid computation dependencies');
  const {operation,semantics}=tensorContract;
  return computation(operation,semantics,operands.map(b=>kappa(b)),prior);
}

// The signed IQ3 codec is one realization. The runtime owns identity,
// capacity, lease checks, cancellation and verified causal settlement.
export function tensorProvider({surface,operation,representation,capacity,execute,alive,otel=telemetry()}) {
  if (!authorization.operations.includes(operation)||!authorization.representations.includes(representation)||
      typeof execute!=='function')throw Error('Unsupported tensor capability');
  if ((surface===localSurface && execute!==localDot)||(surface===consoleSurface && execute!==consoleDot))
    throw Error('Unbound kernel provenance');
  return numericalProvider({lifecycle,operation,semantics,surface,representation,capacity,alive,otel,
    validate:inputs=>inputs.length===api.operands.length && inputs.every(b=>b.length===width),
    requiredBytes:inputs=>width*(inputs.length+1),
    execute:(inputs,signal)=>execute(...inputs.map(packed),signal),
    verify:(inputs,value)=>word(value) && value===reference(...inputs.map(packed)),encode});
}

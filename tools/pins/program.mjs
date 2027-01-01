import {buildObligations} from '../build-obligations.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {modelKappa} from '../../src/prism/admission.mjs';

// One independent incidence, instantiated at every admitted coordinate.
// All uses of an offer in one synchronous numerical call drain together.
// The physical owner reduces their holds by exact offer identity.
export function incidence(){
  const formal=variable=>identity({modelKappa,variable});
  return {consumer:formal('invocation'),port:0,access:'immutable',
    operand:formal('operand'),representation:formal('representation'),
    authority:formal('worker'),lease:formal('publication'),
    requires:[formal('ordered predecessor'),formal('bound coordinate')]};
}
export function program(){
  const {record,bytes}=buildObligations([incidence()]);
  const {memory}=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  return {record,encoded:bytes.toString('base64'),memory:memory.buffer.byteLength};
}

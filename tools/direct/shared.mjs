// One receipt per exclusive write. The single shared control word is a
// release/acquire fence for both the data and the service measurements.
// A revoked grant remains pinned until the writer acknowledges completion.
export const state=Object.freeze({writing:0,ready:1,failed:2,revoked:3,drained:4,poison:5});
export const receiptBytes=Int32Array.BYTES_PER_ELEMENT+2*Float64Array.BYTES_PER_ELEMENT;
export function receipt(){
  return new Int32Array(new SharedArrayBuffer(receiptBytes),0,1);
}
function service(signal){
  return new DataView(signal.buffer,signal.byteOffset+signal.byteLength);
}
export function revoke(signal){
  Atomics.compareExchange(signal,0,state.writing,state.revoked);
}
export function finish(signal,value){
  Atomics.store(signal,0,value);
  Atomics.notify(signal,0);
}
export function complete(signal,hash,place){
  const view=service(signal);
  view.setFloat64(0,hash);
  view.setFloat64(Float64Array.BYTES_PER_ELEMENT,place);
  // No access to the operand is permitted after this publication.
  const prior=Atomics.compareExchange(signal,0,state.writing,state.ready);
  if(prior===state.revoked)finish(signal,state.drained);
  else Atomics.notify(signal,0);
}
export async function settle(signal){
  for(;;){
    const status=Atomics.load(signal,0);
    if(status!==state.writing&&status!==state.revoked)return status;
    const wait=Atomics.waitAsync(signal,0,status);
    if(wait.async)await wait.value;
  }
}
export function costs(signal){
  if(Atomics.load(signal,0)!==state.ready)throw Error('Unpublished proof');
  const view=service(signal);
  const micros=view.getFloat64(0),placement=view.getFloat64(Float64Array.BYTES_PER_ELEMENT);
  if(![micros,placement].every(t=>Number.isSafeInteger(t)&&t>=0))throw Error('Invalid shared proof cost');
  return {micros,placement};
}

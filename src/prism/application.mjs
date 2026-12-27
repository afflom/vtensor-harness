// Release adapters supply immutable manifests. Neither the number of
// checkpoints nor a particular representation catalog is part of admission.
import {identity} from './intent.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';

export function bindCheckpoint(manifest,digest) {
  const {root,shards}=manifest;
  if (!isLabel(6,digest)||identity(manifest)!==digest||!Array.isArray(shards)||!shards.length||
      !shards.every(s=>Number.isSafeInteger(s.bytes)&&s.bytes>0&&isLabel(6,s.kappa))||
      identity(shards.map(({bytes,kappa})=>({bytes,kappa})))!==root)
    throw Error('Unbound checkpoint');
  const size=shards.reduce((n,s)=>n+s.bytes,0);
  if(!Number.isSafeInteger(size))throw Error('Invalid checkpoint size');
  return Object.freeze({root,size,shards:Object.freeze(shards.map(s=>Object.freeze({...s})))});
}

// Physical tensor names belong to the importer. The page resolver receives
// verified role descriptors with explicit rank and ordered consumers.
export function tensorBindings(layout) {
  const entries=new Map();
  for(const {name,kind,rank,projection} of layout) {
    if(!name||!kind||entries.has(name)||!Number.isSafeInteger(rank)||rank<=0)
      throw Error('Invalid tensor binding');
    if(projection && (!projection.family || !Number.isSafeInteger(projection.index)||
        !Number.isSafeInteger(projection.consumers)||projection.index<0||
        projection.index>=projection.consumers))throw Error('Invalid projection binding');
    entries.set(name,Object.freeze({kind,rank,...(projection?{projection:Object.freeze({...projection})}:{})}));
  }
  return name=>entries.get(name);
}

export function transferRing({concurrency,workspaceBytes,pageBytes},ring,bridgeHeap,credits,limits) {
  const positive=n=>Number.isSafeInteger(n)&&n>0;
  if(![concurrency,workspaceBytes,pageBytes,bridgeHeap,credits,limits.occupancyBits,limits.addressBits].every(positive))
    throw Error('Unbound provider pages');
  const ringOffset=ring.ringOffset??bridgeHeap;
  const ringSlots=ring.ringSlots??Math.min(concurrency,credits,limits.occupancyBits);
  const slotBytes=ring.slotBytes??workspaceBytes;
  const end=ringOffset+ringSlots*slotBytes;
  if(![ringOffset,ringSlots,slotBytes,end].every(positive)||
     ringOffset<bridgeHeap||ringSlots>limits.occupancyBits||ringSlots*slotBytes<pageBytes||
     end>=2**limits.addressBits)throw Error('Invalid provider storage geometry');
  return Object.freeze({ringOffset,ringSlots,slotBytes});
}

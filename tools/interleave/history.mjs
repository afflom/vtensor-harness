import transition from '../../prism/linear-use/lineage.json' with {type:'json'};
// Archive the historical delivery harness separately from the current tests.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import archive from '../../prism/interleave/predecessor.json' with {type:'json'};
export function predecessor(path){
  if(!Object.hasOwn(archive,path))return identity(readFileSync(path,'utf8'));
  const {blob,address}=archive[path];
  assert.match(blob,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
  const bytes=execFileSync('git',['cat-file','blob',blob],{encoding:'utf8'});
  assert.equal(identity(bytes),address);
  return address;
}

// Follow authenticated arithmetic transitions to the exact image a
// historical test exercised. Distinct parents without a unique edge,
// unknown successors and cycles must never confer authority.
import {createHash} from 'node:crypto';
import prior from '../../prism/pins/lifecycle.json' with {type:'json'};
import image from '../../prism/interleave/image.json' with {type:'json'};
import factors from '../../prism/factors/lineage.json' with {type:'json'};
const transitions=[transition,...factors,{current:image.wasmSha256,previous:prior.wasmSha256,
  blob:image.original,bytes:image.bytes}];
const sha=data=>createHash('sha256').update(data).digest('hex');
export function arithmetic(artifact,expected){
  let current=sha(artifact);
  const visited=new Set();
  while(current!==expected){
    assert(!visited.has(current),'Cyclic arithmetic transition');
    visited.add(current);
    const matches=transitions.filter(edge=>edge.current===current);
    assert.equal(matches.length,1,'Unknown or ambiguous arithmetic transition');
    const [{blob,bytes,previous}]=matches;
    assert.match(blob,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
    assert(Number.isSafeInteger(bytes)&&bytes>0);
    artifact=execFileSync('git',['cat-file','blob',blob],{maxBuffer:bytes});
    assert.equal(artifact.length,bytes);
    current=sha(artifact);
    assert.equal(current,previous);
  }
  return artifact;
}

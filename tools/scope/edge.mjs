// An admitted replacement inherits the serialized representative of
// the previous state, while recording the actual new consumer. A proof
// names one replacement only. It cannot authorize the next executable.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import reference from '../../prism/factors/index.json' with {type:'json'};
import {validateHost} from '../factors/verify.mjs';
import host from '../../prism/factors/factor-host.json' with {type:'json'};
import rows from '../../prism/factors/contractions.json' with {type:'json'};
import receipt from '../../prism/factors/equivalence.json' with {type:'json'};
import authority from '../../prism/borrow/emission.json' with {type:'json'};

export function transition(prior,reader,program,bindings,index){
  const {execution:{schedule},runtime}=prior;
  assert.deepEqual(prior,authority.validation.prismModel.facets.desiredState);
  validateHost(index,bindings);
  const geometry=({samples,...shape})=>shape;
  for(const expected of reference.cases){
    if(expected.streams>1&&reference.threads!==index.threads)continue;
    assert(index.cases.some(row=>identity(geometry(row))===identity(geometry(expected))));
  }
  assert.equal(runtime.native.providerSha256,index.prior);
  assert.deepEqual(program,rows.linux.program);
  assert.deepEqual(bindings,host);
  assert.equal(bindings.runner.before,schedule.borrow.changes.runner.after);
  const {state,output,...last}=schedule.borrow;
  assert.equal(output,identity(last));
  assert.equal(state.proof,output);
  assert.equal(state.consumer,schedule.routed.backend);
  assert.equal(state.source,schedule.previousProvider);
  assert.equal(reader.image,index.current);
  assert.match(reader.backend,/^blake3:[0-9a-f]{64}$/);
  assert.notEqual(reader.backend,state.consumer);
  const evidence=identity({operation:receipt.checkpoint.checkpointKappa,comparison:index});
  const definition={input:output,program,bindings,source:index.prior,target:index.current,
    previous:identity(state),consumer:reader.backend,evidence};
  const proof=identity(definition);
  return {...definition,output:proof,state:{...state,source:index.prior,consumer:reader.backend,
    evidence,proof}};
}
export function advance(prior,reader,program,bindings,index){
  const borrow=transition(prior,reader,program,bindings,index);
  const next=structuredClone(prior);
  const {schedule}=next.execution;
  next.runtime.native.providerSha256=reader.image;
  schedule.previousProvider=borrow.source;
  schedule.routed.backend=reader.backend;
  schedule.borrow=borrow;
  return next;
}

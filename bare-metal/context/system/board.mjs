import {dispatchProgram} from './dispatch.mjs';
import {frameUnit} from './unit.mjs';
import {intervalProgram} from './intervals.mjs';
import {claims} from './claims.mjs';
import {entry} from './entry.mjs';
import {grants} from './frames.mjs';
// The platform projection can be bound before a workload exists.
import {linker} from './layout.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {protocol} from './protocol.mjs';
import {transport} from './transport.mjs';

import {bankSource} from './bank.mjs';

export function platformProgram(graph,policy){
  return processorProgram(graph,policy)+bankSource(graph.execution);
}

export function processorProgram(graph,policy){
  const {uart:u,memory:m,transport:t,allocation,alignment}=graph.execution;
  assert.equal(graph.execution.capability,'platform');
  grants(graph.execution.frames);
  frameUnit(graph.execution);
  if(policy){
    assert.equal(policy.allocation,allocation);
    assert.equal(policy.alignment,alignment);
  }
  linker(m);
  assert.ok(u.base<m.ram);
  const names={FRAME_STACK:graph.execution.frames.stackBytes,UART:u.base,STACK_ALIGNMENT:m.alignment};
  const defs=Object.entries(names).map(([name,v])=>{
    assert.ok(Number.isSafeInteger(v)&&v>=0);
    return 'pub const '+name+':'+'usize'+'='+v+';';
  });
  assert.match(graph.modelKappa,/^blake3:[0-9a-f]{64}$/);
  assert.match(graph.execution.fault,/^[A-Z][A-Z_]*$/);
  const platform=entry(graph.execution)+claims(graph.execution)+`pub const FAULT:&str="${graph.execution.fault}";
pub const ADDRESS:&str="${graph.modelKappa}";
${defs.join('\n')}
`+intervalProgram(graph.execution);
  return (Object.hasOwn(graph.execution,'dispatch')?dispatchProgram(graph.execution):'')+platform;
}

export function boardFiles(graph,policy){
  assert.ok(graph.execution.dispatch);
  return {platform:platformProgram(graph,policy),protocol:protocol(graph),...transport(graph.execution.transport)};
}

export function platformIdentity(kappa){
  const inputs=['system/dispatch.mjs','../src/boot.rs','src/runtime.rs','src/irq.rs','src/heap.rs','system/intervals.mjs','system/protocol.mjs',
    'src/team.rs','src/virt.rs','system/board.mjs','system/bank.mjs','system/entry.mjs','system/claims.mjs','system/observations.mjs','system/entry.py','system/transport.mjs','system/transactions.mjs','system/board.py',
    'system/contract.mjs','system/indexed.mjs','system/link.mjs','system/frames.mjs','system/operators.mjs','system/workloads.mjs',
    'system/boot.py','system/platform.mjs','system/model.py','system/unit.mjs','system/topology.py','system/layout.mjs'];
  const physical=inputs.map(path=>[path,kappa(readFileSync(new URL('../'+path,import.meta.url)))]);
  const shared=['prism/obligations/demand.mjs','prism/obligations/compile.mjs','prism/obligations/equations.json','prism/obligations/observation.mjs','src/prism/intent.mjs'].map(path=>
    [path,kappa(readFileSync(resolve(process.env.HARNESS||fileURLToPath(new URL('../../../',import.meta.url)),path)))]);
  return kappa(Buffer.from(JSON.stringify([...physical,...shared])));
}

export function bindBoard({admit,kappa},board) {
  const pins=JSON.parse(readFileSync(new URL('../checks/provider.json',import.meta.url)));
  const platform=admit(JSON.parse(readFileSync(new URL('board.json',import.meta.url))));
  assert.ok(platform.execution.dispatch);
  assert.equal(platform.modelKappa,pins.platform,'unreleased platform');
  assert.equal(platform.execution.provider,board.modelKappa);
  assert.equal(platform.execution.implementation,platformIdentity(kappa),'unbound platform implementation');
  for(const name of ['states','events','initial','cells'])
    assert.deepEqual(platform[name],board[name],'incompatible platform lifecycle');
  return platform;
}

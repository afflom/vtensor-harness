import {grants} from './frames.mjs';
// The platform projection can be bound before a workload exists.
import {linker} from './layout.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {protocol} from './protocol.mjs';
import {transport} from './transport.mjs';

export function boardFiles(graph,policy){
  const {uart:u,irq:g,memory:m,transport:t,allocation,alignment,classOperands}=graph.execution;
  assert.equal(graph.execution.capability,'platform');
  grants(graph.execution.frames);
  assert.equal(allocation,'binaryClass');
  assert.equal(alignment,'pointer');
  if(policy){
    assert.equal(policy.allocation,allocation);
    assert.equal(policy.alignment,alignment);
  }
  const values={size:'size',alignment:'align',pointer:'size_of::<usize>()'};
  assert.deepEqual([...classOperands].sort(),Object.keys(values).sort());
  const [first,...rest]=classOperands.map(k=>values[k]);
  const floor=['let n='+first+';',...rest.map(v=>'let n=if n>'+v+' {n} else {'+v+'};')].join('\n');
  linker(m);
  assert.ok(u.base<m.ram && g.doorbell<16);
  assert.ok((g.frame&(g.frame-1))===0 && g.frame>0);
  const names={UART:u.base,STACK_ALIGNMENT:m.alignment,FLAGS:u.flags,EMPTY:u.empty,FULL:u.full,
    FORMAT:u.format,MODE:u.mode,CONTROL:u.control,TX:u.tx|u.enabled,DUPLEX:u.tx|u.rx|u.enabled,
    IGROUPR:g.group,ISENABLER:g.enable,ISPENDR:g.pend,ICPENDR:g.clear,ICFGR:g.config,
    IROUTER:g.route,SGI_FRAME:g.frame,WAKER:g.wake,TYPER:g.type,DOORBELL:g.doorbell,SPECIAL:g.special};
  const types={EMPTY:'u32',FULL:'u32',MODE:'u32',TX:'u32',DUPLEX:'u32',DOORBELL:'u32',SPECIAL:'u64'};
  const defs=Object.entries(names).map(([name,v])=>{
    assert.ok(Number.isSafeInteger(v)&&v>=0);
    return 'pub const '+name+':'+(types[name]??'usize')+'='+v+';';
  });
  assert.match(graph.modelKappa,/^blake3:[0-9a-f]{64}$/);
  assert.match(graph.execution.fault,/^[A-Z][A-Z_]*$/);
  const platform=`pub const FAULT:&str="${graph.execution.fault}";
pub const ADDRESS:&str="${graph.modelKappa}";
${defs.join('\n')}
pub const fn region(size:usize,align:usize)->usize{
    ${floor}
    n.next_power_of_two()
}
pub fn class(layout:core::alloc::Layout)->usize{ region(layout.size(),layout.align()) }
pub fn capacity(page:usize,start:usize,end:usize)->usize {
    (end/page).saturating_sub(start.div_ceil(page))
}
pub fn lease(page:usize,start:usize,end:usize,slot:usize,count:usize)->(usize,usize) {
    assert!(count!=0 && slot<capacity(page,start,end) && count<=slot+1);
    ((end/page-1-slot)*page,count*page)
}
`;
  return {platform,protocol:protocol(graph),...transport(t)};
}

export function platformIdentity(kappa){
  const inputs=['../src/boot.rs','src/runtime.rs','src/irq.rs','src/heap.rs','system/protocol.mjs',
    'src/team.rs','src/virt.rs','system/board.mjs','system/transport.mjs','system/board.py',
    'system/contract.mjs','system/indexed.mjs','system/link.mjs','system/frames.mjs','system/operators.mjs','system/workloads.mjs',
    'system/boot.py','system/platform.mjs','system/model.py','system/topology.py','system/layout.mjs'];
  return kappa(Buffer.from(JSON.stringify(inputs.map(path=>[
    path,kappa(readFileSync(new URL('../'+path,import.meta.url)))
  ]))));
}

export function bindBoard({admit,kappa},board) {
  const pins=JSON.parse(readFileSync(new URL('../checks/provider.json',import.meta.url)));
  const platform=admit(JSON.parse(readFileSync(new URL('board.json',import.meta.url))));
  assert.equal(platform.modelKappa,pins.platform,'unreleased platform');
  assert.equal(platform.execution.provider,board.modelKappa);
  assert.equal(platform.execution.implementation,platformIdentity(kappa),'unbound platform implementation');
  for(const name of ['states','events','initial','cells'])
    assert.deepEqual(platform[name],board[name],'incompatible platform lifecycle');
  return platform;
}

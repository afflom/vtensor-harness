// Cross-check grant and lifetime evidence against actual worker-origin
// transfers. This is a bound for the observed runs, not a claim that all
// possible indirect targets have been statically established.
import assert from 'node:assert/strict';
export function joinedFlow(bind,execution,inventory,trace,receipt,planning,requires){
  const {address,program,steps,region,grant,invariant,local,join,ordered}=execution.dispatch;
  assert.equal(region.program,program);
  assert.deepEqual(region.products,[{step:join,shape:region.partition}]);
  assert.deepEqual(steps[join].bound,ordered);
  assert.deepEqual(steps[join].args,local.map(step=>({step})));
  assert.deepEqual(steps.map(x=>x.step),[...invariant,...local,join]);
  assert.deepEqual(invariant.map(i=>steps[i].axes),[region.partition]);
  assert.deepEqual(local.map(i=>steps[i].axes),[[...region.partition,...ordered]]);
  const reads=region.operands;
  assert.ok(reads.every(o=>invariant.includes(o.step)&&ordered.every(a=>o.sharedOver.includes(a))));
  const source=planning.artifacts.platform.address;
  assert.equal(source,receipt.artifacts['.local/system/platform.rs']);
  const team=receipt.artifacts['src/team.rs'];
  assert.equal(team,receipt.witness.platform.bindings['src/team.rs'][1]);
  const contract=bind('joined.operation',{address,program,steps,region,source,team},requires);
  const partition=bind('joined.partition',{grant,ordered,local},[contract]);
  const separation=trace.decoder.separation;
  assert.deepEqual(Object.keys(separation).sort(),Object.keys(inventory.programs).sort());
  for(const [key,{regions,image}] of Object.entries(inventory.programs)){
    const witness=separation[key];
    assert.equal(witness.image,image);
    const worker=regions.find(r=>r.names.includes('prism_worker'));
    assert.equal(witness.code,worker.code);
    assert.ok(witness.required.some(([pc])=>witness.entry.includes(pc)),'missing entry barrier');
    assert.ok(witness.required.some(([pc])=>!witness.entry.includes(pc)),'missing release barrier');
    for(const [pc] of witness.required)
      assert.ok(worker.accesses.some(([i])=>worker.start+i*Uint32Array.BYTES_PER_ELEMENT===pc));
  }
  const barrier=bind('joined.separation',separation,[partition]);
  const effects=[];
  for(const label of ['decoder','standalone']){
    const {lanes,outcome,joins}=trace[label];
    const programs=outcome.filter(x=>x.startsWith('PROGRAM '));
    assert.equal(programs.length,Number(label==='standalone'));
    const key=label==='decoder'?'provider':programs[0].split(' ')[1];
    const {image,regions}=inventory.programs[key];
    const origin=regions[0].start;
    const entries=new Map(regions.map(r=>[r.start,r]));
    const workers=regions.filter(r=>r.names.includes('prism_worker'));
    assert.equal(workers.length,1);
    const [worker]=workers;
    assert.ok(worker.registerTransfers.length);
    const calls=new Set(worker.registerTransfers.map(i=>worker.start+i*Uint32Array.BYTES_PER_ELEMENT));
    const targets=new Set();
    const counts=lanes.map(({edges})=>{
      let n=0;
      for(const [from,to,count] of edges){
        if(!calls.has(origin+from*Uint32Array.BYTES_PER_ELEMENT))continue;
        const target=entries.get(origin+to*Uint32Array.BYTES_PER_ELEMENT);
        assert.ok(target?.names.some(x=>x.includes('::team::smp::during::call::')),'unbound dispatch target');
        assert.ok(Number.isSafeInteger(count)&&count>0);
        n+=count;
        targets.add(target.code);
      }
      return n;
    });
    assert.equal(counts[0],0);
    const total=counts.reduce((a,b)=>a+b,0);
    const done=outcome.filter(x=>x.startsWith('DONE requests '));
    assert.equal(done.length,1);
    assert.equal(joins.length,Number(done[0].split(' ')[2]));
    const batches=joins.map(line=>{
      const hit=line.match(/^TEAM joined (\d+) worker_batches (\d+) available (\d+)$/);
      assert.ok(hit);
      const [width,n,available]=hit.slice(1).map(Number);
      assert.ok(available===lanes.length&&width>0&&width<=available&&(!n||width>1));
      return n;
    });
    const accepted=batches.reduce((a,b)=>a+b,0);
    assert.ok(Number.isSafeInteger(accepted)&&Number.isSafeInteger(total)&&total<=accepted,
      'more worker resolutions than accepted offers');
    effects.push(bind('joined.'+label,{image,key,worker:worker.code,targets:[...targets].sort(),
      counts,batches,accepted,total,observer:trace.observer},[barrier]));
  }
  return bind('joined.settlement',{join,ordered},effects);
}

// Projection of the linked evidence, never a replacement for live device grants.
import {packagePlan} from '../system/package.mjs';
import assert from 'node:assert/strict';
import {join,resolve} from 'node:path';
const harness=resolve(process.env.HARNESS||'../..');
const {compileIntent,identity}=await import(join(harness,'src/prism/intent.mjs'));

export function physicalFrame({programs,summary},platform) {
  const nodes=[],bindings=Object.create(null),outputs=[],owners=[];
  const prior=identity(['linked realization', 'ordered A64 transfer']);
  function operand(value) {
    const key=identity(value);
    bindings[key]=key;
    return key;
  }
  function derive(operation,semantics,inputs) {
    const id=String(nodes.length);
    nodes.push({id,operation,semantics:identity(semantics),inputs});
    return id;
  }
  const board=operand(platform);
  const materializations=new Map();
  let words=0;
  for(const [workload,p] of Object.entries(programs).sort(([a],[b])=>a<b?-1:a>b?1:0)) {
    const r=p.realization;
    assert.equal(r.segments.filter(row=>row[2].includes('E')).length,1);
    assert.deepEqual(r.segments.map(row=>row.slice(0,5)),p.mappings);
    const machine=operand(p.machine);
    const sections=new Map(r.sections.map(row=>[row[0],row]));
    assert.equal(sections.size,r.sections.length);
    const grants=r.segments.map(([start,size,mode,used,content,names],i)=>{
      assert(size>0&&used>=0&&used<=size&&start+size<=r.limit);
      assert(!(mode.includes('W')&&mode.includes('E')));
      if(i)assert(r.segments[i-1][0]+r.segments[i-1][1]<=start);
      return derive('map',[start,size,mode,names],[board,operand([content,used])]);
    });
    const regions=[],checks=[];
    assert.equal(p.regions.length,r.regions.length);
    for(const [i,region] of p.regions.entries()) {
      const {start,code,effects,continuity}=region;
      const [at,n,digest,owner]=r.regions[i];
      assert.deepEqual([at,n,digest],[start,region.words*Uint32Array.BYTES_PER_ELEMENT,code]);
      const section=sections.get(owner);
      assert(section&&owner<=start&&start+n<=owner+section[1]);
      const mapping=r.segments.findIndex(([base,,mode,used])=>
        mode.includes('E')&&base<=start&&start+n<=base+used);
      assert(mapping>=0);
      words+=region.words;
      // Local identities do not include the image hash, model, unrelated
      // placements, or ordinals in a particular image's transfer dictionary.
      const expression=derive('transfer',[start,n],[machine,operand(code),operand(effects.definitions)]);
      const placed=derive('link',[start,n],[expression,operand(section)]);
      regions.push(placed);
      if(workload==='provider'&&summary.directory){
        for(const [pc,word] of summary.directory.references){
          if(pc<start||pc>=start+n)continue;
          assert.equal((pc-start)%Uint32Array.BYTES_PER_ELEMENT,0);
          assert.equal((word&0x9f000000)>>>0,0x10000000);
          const delta=(((word>>>5)&0x7ffff)<<13>>11)+((word>>>29)&3);
          assert.equal(pc+delta,summary.directory.address);
          assert(!materializations.has(pc));
          materializations.set(pc,derive('address',[pc,word],[placed]));
        }
      }
      const {footprint,addresses,...continuation}=continuity;
      const demand=derive('demand',p.machine.ports,[operand(region.demand)]);
      const accesses=derive('address',[start,n],[expression,operand(footprint),operand(addresses),demand]);
      const placement=derive('placement',[start,n],[accesses,operand(region.placement)]);
      checks.push(derive('verify',[start,n],[placed,grants[mapping],placement,operand(effects),
        operand(continuation),operand(region.retirements),operand([region.registerTransfers,region.returns,region.system,region.accesses])]));
    }
    const image=derive('compose',p.image,[...regions,operand([r.linker,r.data,r.extents])]);
    const proof=derive('reconcile',workload,[image,...grants,...checks,operand([p.control,p.launches,
      r.stack,r.limit,p.transformations,p.evidence??null,...(p.finite?[p.finite]:[])])]);
    outputs.push(image,proof);
    owners.push([workload,p.image]);
  }
  assert.equal(owners.length,summary.images);
  assert.equal(words,summary.words);
  const unresolved=Object.values(summary.counts).reduce((n,row)=>{
    assert.equal(row.established+row.open,row.required);
    assert(Number.isSafeInteger(row.open)&&row.open>=0);
    return n+row.open;
  },0);
  assert.equal(summary.complete,unresolved===0);
  if(summary.package||summary.directory){
    const {directory:d,package:pack}=summary;
    assert.equal(d.image,programs.provider.image);
    assert.equal(pack.members.firmware.sha256,d.image);
    assert.equal(programs.provider.mappings.filter(([base,size,flags])=>
      base<=d.address && d.address+d.bytes<=base+size && flags==='R').length,1);
    const {order,graph:plan}=packagePlan(pack);
    assert.deepEqual(order,pack.order);
    assert.equal(pack.key,plan.key);
    const provider=owners.findIndex(([name])=>name==='provider');
    assert.equal(materializations.size,d.references.length);
    const table=derive('placement',d,[outputs[provider*2],outputs[provider*2+1],board,...materializations.values()]);
    const extents=[];
    let cursor=0;
    assert.equal(pack.layout.length,order.length);
    for(const [i,name] of order.entries()){
      const [role,offset,first,end]=pack.layout[i];
      assert.equal(role,name);
      assert.equal(offset,cursor);
      assert(Number.isSafeInteger(first)&&first>offset);
      assert.equal(end,first+pack.members[name].bytes);
      cursor=end;
      const content=operand(pack.members[name]);
      extents.push(derive('placement',pack.layout[i],name==='firmware'?[content,table]:[content]));
    }
    outputs.push(derive('compose',plan.key,extents));
  }
  const graph=compileIntent({nodes,outputs},bindings,prior);
  const artifacts=owners.map(([workload,image],i)=>({
    workload,image,realization:graph.results[i*2],evidence:graph.results[i*2+1]
  }));
  const boundary=identity({projection:graph.key,platform,summary});
  return {boundary,unresolved,artifacts,graph};
}

import assert from 'node:assert/strict';

// ProfileChunk is emitted by a tracing thread. The isolate is identified
// by process and profile ID, not by the emitting thread. Integrate signed
// deltas even before the first boundary. A sample belongs to [start,end).
export function summarize(boundaries,profiles,clocks){
  const marks=boundaries.toSorted((a,b)=>a.ts-b.ts);
  const {pid}=marks[0];
  assert.deepEqual(marks.map(m=>m.name),clocks.has('prism:first')?
    ['prism:ready','prism:first','prism:done']:['prism:ready','prism:done']);
  const spans=marks.slice(1).map((end,i)=>{
    const start=marks[i];
    assert(start.pid===pid&&end.pid===pid&&start.ts<end.ts);
    const rendererSeconds=clocks.get(end.name).get(pid)-clocks.get(start.name).get(pid);
    assert(Number.isFinite(rendererSeconds)&&rendererSeconds>=0);
    return {start,end,rendererSeconds,workers:new Set(),counts:new Map()};
  });
  const streams=new Map();
  for(const event of profiles){
    if(event.pid!==pid)continue;
    const {id,data}=event;
    if(event.name==='Profile'){
      assert(!streams.has(id)&&Number.isFinite(data.startTime));
      streams.set(id,{t:data.startTime,nodes:new Map()});
      continue;
    }
    const stream=streams.get(id);
    assert(stream,'Missing profile origin');
    // Chrome can emit empty trailing packets. Never accept a gap
    // before the last observed boundary as a complete observation.
    if(!data){
      assert(stream.t>=marks.at(-1).ts,'Incomplete profile');
      continue;
    }
    const {timeDeltas=[],cpuProfile:{nodes=[],samples=[]}={}}=data;
    assert.equal(timeDeltas.length,samples.length);
    for(const {id:node,callFrame:f} of nodes){
      const wasm=f.codeType==='wasm';
      // Only symbols of the pinned numerical module are made public.
      const product=wasm&&URL.canParse(f.url)&&new URL(f.url).pathname==='/cpu.wasm';
      const category=product?'module/'+f.functionName:wasm?'otherWasm':
        ['(idle)','(program)','(garbage collector)'].includes(f.functionName)?f.functionName:'other';
      stream.nodes.set(node,{category,product});
    }
    for(let i=0;i<samples.length;i++){
      stream.t+=timeDeltas[i];
      assert(Number.isFinite(stream.t));
      const span=spans.find(({start,end})=>start.ts<=stream.t&&stream.t<end.ts);
      if(!span)continue;
      const frame=stream.nodes.get(samples[i]);
      assert(frame,'Unresolved profile sample');
      if(frame.product)span.workers.add(id);
      span.counts.set(frame.category,(span.counts.get(frame.category)??0)+1);
    }
  }
  return spans.map(({start,end,rendererSeconds,workers,counts})=>{
    assert(workers.size,'No numerical samples');
    return {from:start.name,to:end.name,elapsedUs:end.ts-start.ts,rendererSeconds,
      numericalProfiles:workers.size,samples:Object.fromEntries([...counts].sort((a,b)=>b[1]-a[1]))};
  });
}

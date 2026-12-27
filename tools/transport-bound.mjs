// Offline diagnostic only. Receipt order contains information which the
// causal worker cannot use until the corresponding routes are evaluated.
import assert from 'node:assert/strict';
import catalog from '../prism/experts.json' with {type:'json'};

const digestBytes=Buffer.from(catalog.root.split(':')[1],'hex').length;
const leaves=new Map(), widths=[];
for(const shard of catalog.shards) for(const {stride,leaves:encoded} of shard.entries) {
  const bytes=Buffer.from(encoded,'base64');
  assert.equal(bytes.length%digestBytes,0);
  for(let i=0;i<bytes.length;i+=digestBytes) {
    const address='blake3:'+bytes.toString('hex',i,i+digestBytes);
    if(!leaves.has(address)) {
      leaves.set(address,widths.length);
      widths.push(stride);
    }
    assert.equal(widths[leaves.get(address)],stride);
  }
}

// Replace the ordered operands of each expert receipt by catalog indices.
// The independently recorded visit volume checks that no route was lost.
export function routes({requests,weights,costs}) {
  assert.equal(weights,catalog.root);
  const strides=new Set(widths);
  const groups=requests.filter(([stride])=>strides.has(stride)).map(([stride,keys])=>
    keys.map(key=>{
      const id=leaves.get(key);
      assert.equal(widths[id],stride);
      return id;
    }));
  const result=transportBound(groups,costs.poolCapacityBytes);
  assert.equal(result.firstBytes,costs.firstReadBytes);
  assert.equal(result.repeatBytes,costs.withinVisitBytes);
  return {weights,groups};
}

// Let each byte occupy an independent slot. At a gather all its operands
// must fit simultaneously. Between gathers retain the nearest next uses.
// Exchanging a retained later byte for an earlier one cannot add a read
// before that earlier demand, and saves one there. This relaxation ignores
// alignment, other tenants, and every constraint on splitting a payload.
export function transportBound(groups,capacity) {
  assert.ok(Number.isSafeInteger(capacity)&&capacity>=0);
  const next=new Map();
  const rows=Array(groups.length);
  for(let i=groups.length-1;i>=0;--i) {
    assert.equal(new Set(groups[i]).size,groups[i].length);
    rows[i]=groups[i].map(id=>{
      const bytes=widths[id];
      assert.ok(bytes>0);
      const item={id,i,bytes,kept:0,next:next.get(id)};
      next.set(id,item);
      return item;
    });
  }
  let firstBytes=0,repeatBytes=0,restoreBytes=0,used=0;
  const retained=[];
  for(const [i,row] of rows.entries()) {
    while(retained.at(-1)?.i===i) retained.pop();
    let pinned=0;
    for(const item of row) {
      pinned+=item.bytes;
      used+=item.bytes-item.kept;
      if(next.get(item.id)===item) firstBytes+=item.bytes;
      else {
        repeatBytes+=item.bytes;
        restoreBytes+=item.bytes-item.kept;
      }
    }
    assert.ok(pinned<=capacity);
    while(used>capacity) {
      const last=retained[0];
      const release=Math.min(last.kept,used-capacity);
      last.kept-=release;
      used-=release;
      if(!last.kept) retained.shift();
    }
    for(const {bytes,next:target} of row) {
      if(!target) { used-=bytes; continue; }
      target.kept=bytes;
      let lo=0,hi=retained.length;
      while(lo<hi) {
        const mid=Math.floor((lo+hi)/2);
        if(retained[mid].i>target.i) lo=mid+1;
        else hi=mid;
      }
      retained.splice(lo,0,target);
    }
  }
  assert.equal(used,0);
  return {firstBytes,repeatBytes,restoreBytes};
}

async function capture(buildPath) {
  const {readFileSync}=await import('node:fs');
  const {resolve,join}=await import('node:path');
  const {probeBrowser}=await import('./probe-browser.mjs');
  const build=resolve(buildPath);
  const {request:vector,text,weights}=JSON.parse(readFileSync('prism/representation-comparison.json'));
  const {output}=await probeBrowser({
    build, vector, recordRoutes:true, sample:()=>{},
    artifact:readFileSync(join(build,'esm/wasm/wllama.wasm')),
  });
  assert.equal(output.text,text);
  const {costs}=output.receipt;
  const {groups}=routes({requests:output.requests,weights,costs});
  console.error({capacity:costs.poolCapacityBytes,actual:costs.withinReadBytes,
    ...transportBound(groups,costs.poolCapacityBytes)});
  const lines=groups.map(row=>'    '+JSON.stringify(row));
  console.log(['{','  "weights": '+JSON.stringify(weights)+',','  "groups": [',
    lines.join(',\n'),'  ]','}'].join('\n'));
}

if(import.meta.main) {
  if(process.argv[2]) await capture(process.argv[2]);
  else {
    const {readFileSync}=await import('node:fs');
    const report=name=>JSON.parse(readFileSync(new URL('../prism/'+name+'.json',import.meta.url)));
    const {groups,weights}=report('route-sample');
    const run=report('representation-comparison');
    assert.equal(weights,run.weights);
    for(const {costs} of run.candidate.trials) {
      for(const capacity of [costs.poolCapacityBytes,costs.graphCapacityBytes]) {
        const bound=transportBound(groups,capacity);
        assert.equal(bound.firstBytes,costs.firstReadBytes);
        assert.equal(bound.repeatBytes,costs.withinVisitBytes);
        console.log(JSON.stringify({capacity,actual:costs.withinReadBytes,...bound}));
      }
    }
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {createConnection} from 'node:net';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {teamChannel,shareTeams} from '../src/host/teams.mjs';
import {sequences} from '../src/native/sequences.mjs';

test('a change in the ready set conserves all compute credits including uneven divisions',async()=>{
  for(const capacity of [1,2,5,12,19]){
    let active=0;
    const claim=shareTeams(()=>capacity),entries=[];
    const team=()=>({maximum:capacity,width:0,async resize(next){
      active+=next-this.width;
      assert.ok(active<=capacity);
      this.width=next;
    }});
    for(let i=0;i<capacity;i++){
      const t=team();
      entries.push([t,await claim(t)]);
      const grants=entries.map(([v])=>v.width);
      assert.equal(active,capacity);
      assert.ok(Math.min(...grants)>0&&Math.max(...grants)-Math.min(...grants)<=1);
    }
    await assert.rejects(claim(team()),/Insufficient/);
    while(entries.length){
      const [[t,drop]]=entries.splice(Math.floor(entries.length/2),1);
      active-=t.width;
      await drop();
      assert.equal(active,entries.length?capacity:0);
    }
  }
});

test('concurrent arrivals wait for a real reduction barrier before entering inference',async()=>{
  const pending=Promise.withResolvers(),started=Promise.withResolvers();
  const root={team:{maximum:7,width:7,async resize(width){
    started.resolve();
    await pending.promise;
    this.width=width;
  }}};
  let closed=0;
  const extend=()=>({ready:Promise.resolve({team:{maximum:7,width:7,
    async resize(width){this.width=width;}}}),close(){closed++;}});
  extend.claim=shareTeams(()=>7);
  const pool=sequences(root,extend);
  const signal=new AbortController().signal;
  const first=await pool.acquire(signal);
  assert.equal(root.team.width,7);
  let entered=false;
  const later=pool.acquire(signal).then(x=>{entered=true;return x;});
  await started.promise;
  assert.equal(entered,false);
  pending.resolve();
  const next=await later;
  assert.deepEqual(pool.status().sequences.map(x=>x.workers),[4,3]);
  await first.release();
  assert.equal(next.state.backend.team.width,7);
  await next.release();
  assert.equal(closed,1);
  assert.equal(pool.busy,false);
});

test('failed grant cannot leak a share or prevent a subsequent admission',async()=>{
  const claim=shareTeams(()=>4);
  const primary={maximum:4,width:4,async resize(width){this.width=width;}};
  const drop=await claim(primary);
  await assert.rejects(claim({maximum:4,width:4,async resize(){throw Error('no channel');}}),/no channel/);
  assert.equal(primary.width,4);
  await drop();
});

test('worker acknowledgements handle framing and refuse stale or mismatched grants',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'prism-control-'));
  const path=join(dir,'cpu');
  const receipts=[];
  const channel=await teamChannel(path,7,n=>receipts.push(n));
  await assert.rejects(channel.resize(1),/did not bind/);
  const peer=createConnection(path);
  t.after(()=>{peer.destroy();channel.close(Error('done'));rmSync(dir,{recursive:true,force:true});});
  await once(peer,'connect');
  const ack=channel.resize(7);
  const [word]=await once(peer,'data');
  peer.write(word.subarray(0,1));
  peer.write(word.subarray(1));
  await ack;
  await channel.resize(7);
  assert.deepEqual(receipts,[7]);
  await assert.rejects(channel.resize(0),/Invalid/);
  const refused=channel.resize(6);
  await once(peer,'data');
  peer.write(word);
  await assert.rejects(refused,/Mismatched/);
  await assert.rejects(channel.resize(7),/Mismatched/);
});

test('cancellation at a reduction barrier returns the entire grant to the original worker',async()=>{
  const change=Promise.withResolvers(),ack=Promise.withResolvers();
  const root={team:{maximum:6,width:6,async resize(next){
    change.resolve();
    await ack.promise;
    this.width=next;
  }}};
  let releases=0;
  const extend=()=>({ready:Promise.resolve({team:{maximum:6,width:6,
    async resize(next){this.width=next;}}}),close(){releases++;}});
  extend.claim=shareTeams(()=>6);
  const second=new AbortController();
  const pool=sequences(root,extend);
  const first=await pool.acquire(new AbortController().signal);
  const pending=pool.acquire(second.signal);
  await change.promise;
  second.abort();
  ack.resolve();
  await assert.rejects(pending,{name:'AbortError'});
  assert.equal(releases,1);
  assert.equal(root.team.width,6);
  assert.equal(pool.status().sequences.length,1);
  await first.release();
  await pool.join();
});

test('a small physical team cannot strand threads owed to another ready sequence',async()=>{
  const claim=shareTeams(()=>9);
  const teams=[9,1,2].map(maximum=>({maximum,width:maximum,async resize(next){this.width=next;}}));
  const drops=await Promise.all(teams.map(claim));
  assert.deepEqual(teams.map(v=>v.width),[6,1,2]);
  await Promise.all(drops.map(drop=>drop()));
});

test('the packaged worker preserves independent fresh scores across compute grant changes',async()=>{
  const {default:trial}=await import('../prism/teams.json',{with:{type:'json'}});
  const {default:reference}=await import('../prism/worker-restart.json',{with:{type:'json'}});
  for(const key of ['modelKappa','weights','runtime']){
    assert.match(trial[key],/^blake3:[a-f0-9]{64}$/);
    assert.equal(trial[key],reference[key]);
  }
  const {maximum,events,snapshots,overlap,isolated}=trial;
  assert.ok(overlap.length>1);
  assert.equal(new Set(overlap.map(row=>row.input)).size,overlap.length);
  assert.equal(overlap.length,isolated.length);
  for(const [i,row] of overlap.entries()){
    assert.match(row.output,/^blake3:[a-f0-9]{64}$/);
    assert.equal(row.input,isolated[i].input);
    assert.equal(row.output,isolated[i].output);
    for(const item of [row,isolated[i]]){
      assert.equal(item.timings.cache_n,0);
      assert.ok(item.timings.prompt_n>0&&item.timings.predicted_n>0);
    }
  }
  assert.ok(events.some(({width})=>width<maximum));
  assert.ok(events.every(({width,ms})=>width>0&&width<=maximum&&ms>=0));
  assert.ok(snapshots.some(row=>row.length===overlap.length&&row.every(width=>width>0)));
  for(const row of snapshots)assert.ok(row.reduce((sum,width)=>sum+width,0)<=maximum);
  assert.deepEqual(snapshots.at(-2),[maximum]);
  assert.deepEqual(snapshots.at(-1),[]);
});

test('the installed listener serves independent readers during another active request',async()=>{
  const {default:clients}=await import('../prism/concurrent.json',{with:{type:'json'}});
  const {default:trial}=await import('../prism/teams.json',{with:{type:'json'}});
  assert.equal(clients.modelKappa,trial.modelKappa);
  assert.equal(clients.weights,trial.weights);
  assert.ok(clients.peak<clients.connections&&clients.peak>1);
  assert.ok(clients.teams.some(widths=>widths.length===clients.peak&&widths.every(n=>n>0)));
  assert.equal(clients.clients.length+1,clients.connections);
  assert.equal(clients.initial,'cancelled');
  assert.equal(clients.separateResponses,true);
  assert.equal(clients.original.total,clients.atSecondCompletion.total);
  for(const reader of clients.clients){
    assert.equal(reader.answer.trim(),'7');
    assert.equal(reader.usage.input_tokens_details.cached_tokens,0);
    assert.ok(reader.firstMs>0&&reader.firstMs<=reader.elapsedMs);
  }
  const {successor}=clients;
  assert.equal(successor.answer.trim(),'8');
  assert.ok(successor.firstMs>0&&successor.firstMs<=successor.elapsedMs);
  const cached=successor.usage.input_tokens_details.cached_tokens;
  assert.ok(cached>=clients.clients[0].usage.input_tokens&&cached<successor.usage.input_tokens);
  const {samples,cpuMicros,peakPssBytes,peakChargedBytes,peakAnonBytes}=clients.observed;
  assert.ok(samples>1&&cpuMicros>0&&peakPssBytes>0&&peakChargedBytes>0&&peakAnonBytes>0);
});

test('queue rebuild and pinned reference preserve every measured score and reduction',async()=>{
  const {default:current}=await import('../prism/queue-dot.json',{with:{type:'json'}});
  const {default:pinned}=await import('../prism/dot-profile.json',{with:{type:'json'}});
  const {default:encoded}=await import('../prism/encoded-comparison.json',{with:{type:'json'}});
  assert.deepEqual(pinned.libraries,encoded.semantics.libraries);
  assert.equal(current.libraries['ggml-cpu'],pinned.libraries['ggml-cpu']);
  assert.match(current.libraries['ggml-base'],/^blake3:[a-f0-9]{64}$/);
  const {identity}=await import('../src/prism/intent.mjs');
  const {default:before}=await import('../prism/dot-native.json',{with:{type:'json'}});
  const {default:after}=await import('../prism/trunk-native.json',{with:{type:'json'}});
  assert.equal(pinned.serving,identity(before));
  assert.equal(current.serving,identity(after));
  for(const key of ['weights','comparison','rows'])assert.deepEqual(before[key],after[key]);
  for(const key of ['comparison','roundtrip','encoded'])
    assert.deepEqual(current[key],pinned[key]);
});

// Independent inverse. Only the emitter's output and archived evidence are
// inputs here. Never let a changed publisher stand in for an old reader.
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
const journal='.local/system/checkpoint.rs',session='src/session.rs';
const changed=['src/context.rs','src/image.rs',session];
const digest=(kappa,source)=>kappa(Buffer.from(source));
const pin=(kappa,source)=>({address:digest(kappa,source),bytes:Buffer.byteLength(source)});
function after(body,marker){
  const parts=body.split(marker);
  assert.equal(parts.length,2,marker);
  return parts[1];
}
function order(text,parts){
  for(const part of parts){
    const i=text.indexOf(part);
    assert(i>=0,part);
    text=text.slice(i+part.length);
  }
}
import {invert as undoSupport} from './support-flow.mjs';
// A compiler may realize an existing relation again without advancing
// the platform or changing the continuation. Invert its physical edges
// before checking the older platform step. Never rewrite either receipt.
export function alignSupport(kappa,current,prior,modified){
  const {files,receipt,planning,decoder}=current;
  const normalized={...files};
  for(const [name,proof] of Object.entries(receipt.witness)){
    if(!proof?.price||!proof.projections||!proof.bindings)continue;
    const before=prior.receipt.witness[name];
    assert.deepEqual(proof,decoder.execution.equivalence.substitutions[name]);
    assert.deepEqual(before,prior.decoder.execution.equivalence.substitutions[name]);
    function split({bindings,projections,...law}){
      const outputs={...projections},origins={};
      for(const [path,[origin,value]] of Object.entries(bindings)){
        assert(!Object.hasOwn(outputs,path));
        outputs[path]=value;
        origins[path]=origin;
      }
      return {inputs:{law,origins,paths:Object.keys(outputs).sort()},outputs};
    }
    const a=split(before),b=split(proof);
    assert.deepEqual(a.inputs,b.inputs,'changed support relation');
    for(const path of b.inputs.paths){
      if(a.outputs[path]===b.outputs[path])continue;
      const [,key]=/^\.local\/system\/(\w+)\.rs$/.exec(path)??[];
      assert(key&&!modified.includes(key),'ambiguous support reader');
      for(const [edge,frame] of [[a,prior],[b,current]]){
        const observation=pin(kappa,frame.files[path]);
        assert.equal(edge.outputs[path],observation.address);
        assert.equal(frame.receipt.artifacts[path],observation.address);
        assert.deepEqual(frame.planning.artifacts[key],observation);
      }
      normalized[path]=prior.files[path];
      modified.push(key);
    }
  }
  return normalized;
}
export function project(kappa,decoder,files,receipt,planning){
  const {persistence,successors,platform,scope}=decoder.execution.equivalence.substitutions;
  const {cohort,algebra}=decoder.execution.equivalence.substitutions;
  const controller='.local/system/protocol.rs';
  if(Object.hasOwn(files,controller)){
    // Restore the immediate producer before applying earlier inverses.
    // The transition transfer can move between platforms, while every
    // historical operand retains its own producing platform identity.
    const paths=readdirSync('checks').map(name=>'checks/'+name+'/').filter(path=>
      existsSync(path+'continuation.json')&&kappa(readFileSync(path+'continuation.json'))===platform.evidence[0]);
    assert.equal(paths.length,1);
    const read=key=>JSON.parse(readFileSync(paths[0]+key+'.json'));
    const before=read('continuation'),plan=read('planning'),source=read('recording');
    const old=read('decoder').admission.prismModel;
    const previous=old.facets.desiredState.execution;
    assert.equal(plan.decoder,old.modelKappa);
    assert.equal(planning.decoder,decoder.modelKappa);
    for(const key of ['lifecycle','arithmetic'])assert.equal(planning[key],plan[key]);
    const {members,normal,platform:hardware,rule,guard,...claims}=receipt.witness;
    assert.equal(normal,receipt.continuation);
    assert.equal(members[0].contract,normal);
    assert.deepEqual(members.slice(1),before.witness.members);
    assert.deepEqual(hardware.predecessors.slice(1),before.witness.platform.predecessors);
    assert.equal(hardware.predecessors[0].stamp,before.witness.platform.linked);
    assert.equal(hardware.predecessors[0].identity,previous.runtime.platform);
    assert.deepEqual(platform.evidence.slice(1),previous.equivalence.substitutions.platform.evidence);
    const modified=['platform'];
    files=alignSupport(kappa,{files,receipt,planning,decoder},
      {files:source,receipt:before,planning:plan,decoder:{execution:previous}},modified);
    for(const [name,value] of Object.entries(claims)){
      if(value?.price&&value.bindings&&value.projections)continue;
      assert.deepEqual(value,before.witness[name]);
    }
    assert.deepEqual(Object.keys(receipt.witness).sort(),Object.keys(before.witness).sort());
    const {[controller]:body,...other}=files;
    const hasController=Object.hasOwn(source,controller);
    const sameProtocol=body===source[controller];
    const team='src/team.rs';
    assert.deepEqual(pin(kappa,body),planning.artifacts.protocol);
    if(sameProtocol){
      assert.deepEqual(files,source);
      assert.equal(kappa(readFileSync(paths[0]+'team.rs')),before.artifacts[team]);
      assert.deepEqual(platform.bindings[team],[before.artifacts[team],receipt.artifacts[team]]);
      assert.deepEqual(hardware.bindings,platform.bindings);
      assert.equal(hardware.predecessors[0].readers[team],before.artifacts[team]);
      assert.notEqual(receipt.artifacts[team],before.artifacts[team]);
    }else if(hasController){
      modified.push('protocol');
      const {[controller]:prior,...original}=source;
      assert.deepEqual(other,original);
      assert.deepEqual(pin(kappa,prior),plan.artifacts.protocol);
      assert.equal(before.artifacts[team],receipt.artifacts[team]);
      // The ABI and every consumer, including cancellation and refusal,
      // must survive the new instruction selection. Check both table images.
      const prefix=prior.slice(0,prior.indexOf('#[inline(never)]'));
      const native=prior.slice(prefix.length);
      assert.ok(body.startsWith(prefix+'#[cfg(all(target_os="none",target_arch="aarch64"))]'));
      assert.ok(body.endsWith('#[cfg(not(all(target_os="none",target_arch="aarch64")))]\n'+native));
      const data=prior.split('\n').find(s=>s.startsWith('static DOMAIN:'));
      assert.ok(data&&body.split(data).length===3);
    }else{
      modified.push('protocol');
      assert.deepEqual(other,source);
      const prior=readFileSync(paths[0]+'protocol.rs','utf8');
      assert.deepEqual(pin(kappa,prior),plan.artifacts.protocol);
      // Compare every caller's exact ordered event path, including errors.
      const restore=body.slice(body.indexOf('impl State {')).replaceAll('*self=resolve(*self,','self.step(');
      assert.equal(restore,prior.slice(prior.indexOf('impl State {')));
    }
    const artifacts={...receipt.artifacts},inventory={...planning.artifacts};
    if(sameProtocol)artifacts[team]=before.artifacts[team];
    for(const key of modified){
      const path='.local/system/'+key+'.rs';
      assert.equal(inventory[key].address,artifacts[path]);
      assert.notEqual(artifacts[path],before.artifacts[path]);
      assert.equal(plan.artifacts[key].address,before.artifacts[path]);
      artifacts[path]=before.artifacts[path];
      inventory[key]=plan.artifacts[key];
    }
    assert.deepEqual(inventory,plan.artifacts);
    assert.deepEqual({...receipt,artifacts,witness:before.witness,continuation:before.continuation,
      surfaceId:before.surfaceId},before);
    const projected=project(kappa,{execution:previous,modelKappa:old.modelKappa},source,before,plan);
    const revision=projected.revision;
    assert.equal(revision.current.continuation,before.continuation);
    const readers=Object.fromEntries(Object.keys(platform.bindings).map(path=>{
      const edge=[before.artifacts[path],receipt.artifacts[path]];
      assert.deepEqual(platform.bindings[path],edge);
      assert.equal(hardware.predecessors[0].readers[path],edge[0]);
      return [path,edge];
    }));
    const epoch={stamp:before.witness.platform.linked,workload:before.artifacts['.local/system/workloads.rs'],
      ingress:before.witness.ingress};
    // Reverse the physical substitution only. The demand being checked
    // still belongs to the current decoder and its compilation receipt.
    return {...projected,planning:{...planning,artifacts:projected.planning.artifacts},revision:{current:receipt,
      inventory:{...revision.inventory,platform:planning.artifacts.platform,protocol:planning.artifacts.protocol},
      history:hasController?[{...epoch,protocol:before.artifacts[controller]},...revision.history]:
        [epoch,...revision.history].map(row=>({...row,protocol:before.artifacts[controller]})),
      readers:[...(revision.readers??[]),readers],steps:(revision.steps??1)+1}};
  }
  const current=receipt;
  for(const proof of [algebra,cohort])if(proof)({files,receipt,planning}=undoSupport(kappa,proof,files,receipt,planning));
  let revision;
  if(scope.observations){
    // The new authority reissued a platform and result binder. Recover
    // their precise predecessor before applying earlier inverses. Nothing
    // else in the executable inventory can change at this boundary.
    const receipts=new Map();
    for(const entry of readdirSync('checks')){
      const path='checks/'+entry+'/continuation.json';
      if(!existsSync(path))continue;
      const bytes=readFileSync(path),id=kappa(bytes);
      if(!platform.evidence.includes(id))continue;
      assert(!receipts.has(id));
      receipts.set(id,{entry,body:JSON.parse(bytes)});
    }
    const {entry,body:before}=receipts.get(platform.evidence[0]);
    const prior=JSON.parse(readFileSync('checks/'+entry+'/planning.json'));
    const history=platform.evidence.map((id,i)=>{
      const {body}=receipts.get(id);
      const stamp=body.artifacts['.local/system/platform.rs'];
      assert.equal(stamp,receipt.witness.platform.predecessors[i].stamp);
      return {stamp,workload:body.artifacts['.local/system/workloads.rs'],ingress:body.witness.ingress};
    });
    assert.equal(new Set(history.map(row=>row.stamp)).size,history.length);
    revision={current,inventory:planning.artifacts,history};
    const {normal,members,platform:hardware,rule,guard,...rest}=receipt.witness;
    assert.equal(normal,receipt.continuation);
    assert.equal(members[0].contract,normal);
    assert.deepEqual(members.slice(1),before.witness.members);
    assert(!before.witness.members.some(m=>m.contract===normal));
    assert.deepEqual(hardware.predecessors.slice(1),before.witness.platform.predecessors);
    assert.equal(hardware.predecessors[0].stamp,before.witness.platform.linked);
    assert.equal(hardware.linked,receipt.artifacts['.local/system/platform.rs']);
    assert.equal(receipt.root,before.root);
    assert.equal(receipt.modelKappa,before.modelKappa);
    for(const [key,value] of Object.entries(rest))assert.deepEqual(value,before.witness[key]);
    assert.deepEqual(Object.keys(receipt.witness).sort(),Object.keys(before.witness).sort());
    const artifacts={...receipt.artifacts};
    planning=structuredClone(planning);
    for(const key of ['platform','workloads']){
      const path='.local/system/'+key+'.rs';
      assert.equal(planning.artifacts[key].address,artifacts[path]);
      assert.notEqual(artifacts[path],before.artifacts[path]);
      assert.equal(prior.artifacts[key].address,before.artifacts[path]);
      planning.artifacts[key]=prior.artifacts[key];
      artifacts[path]=before.artifacts[path];
    }
    assert.deepEqual(artifacts,before.artifacts);
    receipt=before;
  }
  const {domain,evidence,bindings,relation,...extra}=persistence;
  assert.equal(relation,'borrowed ordered product');
  assert.deepEqual(extra,{});
  const paths=readdirSync('checks').map(x=>'checks/'+x+'/').filter(p=>
    existsSync(p+'continuation.json')&&kappa(readFileSync(p+'continuation.json'))===evidence);
  assert.equal(paths.length,1);
  const read=path=>readFileSync(paths[0]+path,'utf8');
  const old=JSON.parse(read('continuation.json'));
  const prior=JSON.parse(read('recording.json'));
  const source=read('checkpoint.rs'),writer=read('session.rs');
  const {artifacts,witness}=structuredClone(receipt);
  const {execution,lease,columns,directory,publication,...inherited}=witness;
  const plan=structuredClone(planning);
  const {coordinates,ownership}=decoder.execution.equivalence.substitutions;
  function invert(rule,reader) {
    assert.equal(artifacts[reader],rule.current);
    const archives=readdirSync('checks').map(d=>'checks/'+d+'/continuation.json')
      .filter(p=>existsSync(p)&&kappa(readFileSync(p))===rule.evidence);
    assert.equal(archives.length,1);
    const predecessor=JSON.parse(readFileSync(archives[0]));
    assert.equal(predecessor.artifacts[reader],rule.prior);
    artifacts[reader]=rule.prior;
    assert.deepEqual(artifacts,predecessor.artifacts);
    assert.equal(receipt.continuation,predecessor.continuation);
    return predecessor;
  }
  const {holds,execution:dispatch}=decoder.execution.equivalence.substitutions;
  if(execution||dispatch){
    assert.deepEqual(execution,dispatch);
    const {unit,adapter,projection,current}=execution;
    assert.equal(adapter,'src/projection.rs');
    assert.equal(unit,'.local/system/execution.rs');
    assert.equal(artifacts[unit],projection);
    assert.equal(plan.artifacts.execution.address,projection);
    assert.equal(digest(kappa,files[adapter]),current);
    delete artifacts[unit];
    delete plan.artifacts.execution;
    const previous=invert(execution,adapter);
    assert.deepEqual(previous.witness.lease,lease);
    assert.equal(digest(kappa,prior[adapter]),execution.prior);
    files={...files,[adapter]:prior[adapter]};
  }
  if(lease||holds){
    assert.deepEqual(lease,holds);
    assert.equal(lease.adapter,'src/resident.rs');
    assert.equal(lease.unit,'.local/system/holds.rs');
    assert.equal(artifacts[lease.unit],lease.projection);
    assert.equal(plan.artifacts.holds.address,lease.projection);
    delete plan.artifacts.holds;
    delete artifacts[lease.unit];
    const previous=invert(lease,lease.adapter);
    assert.deepEqual(columns,previous.witness.columns);
  }
  if(columns||coordinates){
    assert.deepEqual(columns,coordinates);
    assert.equal(columns.adapter,'src/arena.rs');
    assert.equal(columns.unit,'.local/system/coordinates.rs');
    assert.equal(artifacts[columns.unit],columns.projection);
    assert.equal(plan.artifacts.coordinates.address,columns.projection);
    delete plan.artifacts.coordinates;
    delete artifacts[columns.unit];
    const previous=invert(columns,columns.adapter);
    assert.deepEqual(directory,previous.witness.directory);
  }
  if(ownership||directory){
    assert.deepEqual(directory,ownership);
    assert.equal(directory.reader,'src/mapping.rs');
    invert(directory,directory.reader);
  }
  assert.deepEqual(publication,{domain,evidence,bindings,prior:digest(kappa,source),current:digest(kappa,files[journal])});
  assert.equal(publication.prior,old.artifacts[journal]);
  assert.equal(publication.current,artifacts[journal]);
  assert.equal(digest(kappa,writer),old.artifacts[session]);
  assert.deepEqual(Object.keys(bindings).sort(),changed);
  for(const path of changed){
    assert.deepEqual(bindings[path],[old.artifacts[path],artifacts[path]]);
    assert.equal(digest(kappa,files[path]),artifacts[path]);
    if(path!==session)assert.equal(digest(kappa,prior[path]),old.artifacts[path]);
    artifacts[path]=old.artifacts[path];
  }
  const {[session]:body,[journal]:code,...rest}=files;
  assert.deepEqual({...rest,'src/image.rs':prior['src/image.rs'],'src/context.rs':prior['src/context.rs']},prior);
  assert.equal(after(body,'pub fn restart('),after(writer,'pub fn restart('));
  const product=after(code,"impl Record<'_> {").split('\nfn layer_extent(')[0];
  assert.equal(product.trim(),after(source,'impl Record {').trim());
  const effects=Object.values(successors.domain.effects);
  const targets=Object.fromEntries(effects.map(({operation,state,realization:{target,kind}})=>[target,{operation,state,kind}]));
  assert.equal(effects.length,Object.keys(targets).length);
  assert.deepEqual(domain.targets,targets);
  assert.equal(domain.domain,decoder.execution.continuation.domain);
  assert.deepEqual([domain.charge,domain.visibility,domain.ownership,domain.order],
    ['sum of aligned extents','after root','borrow',['index','kv','state','checkpoint']]);
  for(const [name,region] of [['layer','state'],['root','checkpoint']]){
    const [sizes]=after(code,'fn '+name+'_extent(').split('\n');
    const [send]=after(code,'fn '+name+'_payload(').split('\n}\n');
    const records=domain.regions[region].map(x=>x.record);
    assert.deepEqual(Array.from(sizes.matchAll(/Extent::(\w+)\(/g),m=>m[1]),records);
    assert.deepEqual(Array.from(send.matchAll(/out\.(\w+)\(/g),m=>m[1]),records);
    for(const {record,fields} of domain.regions[region]){
      if(fields)assert.deepEqual(fields.map(pair=>pair[1]),decoder.execution.continuation.records[record].map(pair=>pair[1]));
    }
  }
  assert(!body.includes('mem::take'));
  order(body,['fn admit(chat: &chat::Chat','roots','try_reserve_exact','directory(s, group)?',
    'layer_extent(s, full, tail.len())?','root_extent(chat)?','missing.try_reserve_exact','db.reserve(&demand)?',
    'fn issue(&mut self, chat: &chat::Chat','"index"','"kv"','"state"','layer_payload(',
    'assert!(sealed.0.next().is_none())','"checkpoint"','root_payload(','out.0.finish()',
    'fn attach(&self, chat: &mut chat::Chat)','pub fn checkpoint(','Publication::admit(chat, db)?',
    'plan.issue(chat, db)','plan.attach(chat)','Ok((root, plan.head))']);
  order(files['src/image.rs'],['match decode::checkpoint(','Ok((addr, len))','"CHECKPOINT ','Err(reason) => report!("REJECT ']);
  order(files['src/context.rs'],['self.hash.update(&self.buffer[..self.used])','self.buffer[self.used..width].fill(0)',
    '.write(self.db.cursor','self.db.cursor += width','assert_eq!(self.left, 0)','self.hash.finalize()',
    '.checked_add(demand.bytes)','end > self.device.capacity()','buffer.try_reserve_exact','boundary.max(address.offset)']);
  artifacts[journal]=publication.prior;
  const previous={...receipt,artifacts,witness:inherited};
  assert.deepEqual({...previous,surfaceId:old.surfaceId,witness:{...inherited,rule:old.witness.rule}},old);
  assert.deepEqual(plan.artifacts.checkpoint,pin(kappa,code));
  plan.artifacts.checkpoint=pin(kappa,source);
  return {recording:prior,continuation:previous,planning:plan,publication,revision};
}

// Invert substitutions in reverse dependency order for independent readers.
import {reconcile} from './observation-flow.mjs';
export function reviewObservation(kappa,model,files,receipt,planning){
  const prior=project(kappa,model,files,receipt,planning);
  return reconcile(kappa,model,prior.recording,prior.continuation,prior.planning);
}

export function attest(bind,prior,projected,trial,device,trace,kappa){
  assert.match(trial.digest,/^[a-f0-9]{64}$/);
  const [sector,page]=trial.widths;
  assert(Number.isSafeInteger(sector)&&sector>0&&page%sector===0&&page>=sector);
  assert(trial.bytes>page&&trial.bytes%sector===0&&trial.resumed>0);
  const one=re=>{
    const matches=Array.from(trace.matchAll(re));
    assert.equal(matches.length,1);
    return matches[0].slice(1).map(Number);
  };
  const [root,padded,transfer,descriptors,resolved]=one(/^PUBLICATION root (\d+) padded (\d+) transfer (\d+) descriptors (\d+) resolved (\d+)$/gm);
  const [offset,length]=one(/^CHECKPOINT (\d+) (\d+) [a-f0-9]{64}$/gm);
  const [writes,sent,end]=one(/^HISTORY reads 0 writes (\d+) received 0 sent (\d+) end (\d+)$/gm);
  assert.equal(root,length);
  assert.equal(offset+Math.ceil(length/sector)*sector,padded);
  assert.equal(padded,sent);
  assert.equal(end,sent);
  assert(transfer>0&&transfer<=page&&transfer%sector===0);
  const word=BigUint64Array.BYTES_PER_ELEMENT;
  const address=word+trial.digest.length/2;
  const states=writes-resolved-1;
  assert(states>0);
  assert.equal(descriptors,states*(word+address)+resolved*address);
  const inputs=Object.fromEntries(['Publication.lean','publication.rs','publication.sh','context.rs','checkpoint.py','publication_device.py']
    .map(p=>[p,kappa(readFileSync('tests/'+p))]));
  const law=bind('publication.product',projected.publication,[prior]);
  const grant=bind('publication.reserve',{padded,transfer,descriptors,resolved},[law]);
  const issue=bind('publication.issue',{writes,offset,length,states,trace:digest(kappa,trace)},[grant]);
  assert.equal(device.sector,sector);
  assert.deepEqual(device.interruption,{backend:device.volume,root:device.volume});
  assert.equal(device.volume,device.recovery);
  assert.equal(device.extents.length,writes);
  assert.deepEqual(device.extents.at(-1),[offset,length]);
  assert.equal(trace.match(/^firmware (\w+)$/m)[1],device.firmware);
  let cursor=0,issued=0;
  for(const [start,logical] of device.extents){
    assert.equal(start,cursor);
    assert(Number.isSafeInteger(logical)&&logical>0);
    let remaining=Math.ceil(logical/sector)*sector;
    while(remaining){
      const width=Math.min(remaining,transfer);
      assert.deepEqual(device.requests[issued++],[cursor,width]);
      cursor+=width;
      remaining-=width;
    }
  }
  assert.deepEqual([cursor,issued],[padded,device.requests.length]);
  const transport=bind('publication.device',device,[issue]);
  const independent=bind('publication.inverse',{inputs,trial},[law]);
  return bind('publication.attach',projected.continuation.continuation,[transport,independent]);
}

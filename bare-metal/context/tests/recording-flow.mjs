import {recover} from './frontier-flow.mjs';
// Check the actual linked bodies without importing the successor compiler,
// Rust emitter, record packer or compatibility proof.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const read=name=>readFileSync(name,'utf8');
const body='.local/system/machine.rs',caller='src/decode.rs';
export function sources(){
  const projection='.local/system/frontier.rs';
  const grantFiles=['.local/system/protocol.rs','src/resident.rs','.local/system/algebra.rs','.local/system/economy.rs','src/partial.rs','.local/system/cohort.rs','.local/system/support.rs','src/session.rs','.local/system/checkpoint.rs','.local/system/grants.rs','src/chat.rs','src/image.rs','src/context.rs','src/transition.rs','src/projection.rs'];
  return {...Object.fromEntries(grantFiles.map(f=>[f,read(f)])),[body]:read(body),[caller]:read(caller),[projection]:read(projection),
    'src/paths.rs':read('src/paths.rs'),'.local/system/ancestry.rs':read('.local/system/ancestry.rs'),
    'src/reuse.rs':read('src/reuse.rs'),'.local/system/residency.rs':read('.local/system/residency.rs'),
    'src/products.rs':read('src/products.rs'),'.local/system/resolution.rs':read('.local/system/resolution.rs'),
    'src/selection.rs':read('src/selection.rs'),'.local/system/winner.rs':read('.local/system/winner.rs')};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  assert.deepEqual(process.argv.slice(2),['--capture']);
  console.log(JSON.stringify(sources()));
}

// Reconstruct the old struct expressions from the emitted Rust parameters,
// ownership operations and call sites. The compiler's inverse instead
// projects the typed domain, independently of these expressions.
export function unpack(source,domain,runtime){
  const code=source[body],site=source[caller];
  const start=code.lastIndexOf('impl Step {');
  assert.ok(start>0);
  const lines=code.slice(start).split('\n');
  assert.equal(lines.shift(),'impl Step {');
  assert.deepEqual(lines.splice(-2),['}','']);
  const calls=new Map();
  for(const line of lines){
    const [,name,parameters,slot,payload]=line.match(
      /^    fn record_(\w+)\(&mut self,(.+)\)\{self\.(\w+)\.push\((.+)\);\}$/);
    const types=parameters.split(',').map((decl,i)=>{
      const [id,type]=decl.split(':');
      assert.equal(id,'p'+i);
      assert.equal(decl,id+':'+type);
      return type;
    });
    const [key]=Object.keys(domain.records).filter(k=>k.toLowerCase()===name);
    const record=domain.records[key];
    const side=record.selector==='conditional';
    assert.equal(slot,side?'conditioning':'stages');
    const layout=runtime.changes[key];
    const fields=Object.keys(layout);
    let values;
    if(side){
      assert.equal(fields.length,1);
      values=[payload];
    }else{
      const [,variant,labels]=payload.match(/^Change::(\w+)\{(.*)\}$/);
      assert.equal(variant,key);
      const parts=labels.split(/,(?=\w+:)/).map(x=>x.split(':'));
      assert.deepEqual(parts.map(([k])=>k),fields);
      assert.ok(parts.every(p=>p.length===2));
      values=parts.map(([,v])=>v);
    }
    let cursor=0;
    const ownership=values.map((v,i)=>{
      const field=fields[i],binding=record.payload[field],shape=layout[field];
      assert.deepEqual(shape,binding.domain);
      const kind=/^p\d+$/.test(v)?'move':/^p\d+\.clone\(\)$/.test(v)?'copy':'join';
      if(kind==='join')assert.match(v,/^\[p\d+(, p\d+)*\]\.concat\(\)$/);
      assert.equal(kind,binding.mode);
      const ids=[...v.matchAll(/p(\d+)/g)].map(m=>Number(m[1]));
      assert.equal(ids.length,binding.parts.length);
      for(const id of ids){
        assert.equal(id,cursor++,'nonlinear producer');
        const scalar=shape[0];
        const ty=kind==='join'?'&['+scalar+']':(kind==='copy'?'&':'')+'Vec<'+scalar+'>';
        assert.equal(types[id],ty);
      }
      return {field,kind,ids};
    });
    assert.equal(cursor,types.length);
    assert.ok(!calls.has(name));
    calls.set(name,{key,fields,values,slot,ownership,types,side});
  }
  assert.equal(calls.size,Object.keys(domain.records).length);
  const used=new Set();
  const previous=site.replace(/^([ ]+)(\S+)\.record_(\w+)\(([^\n]+)\);$/gm,
    (statement,pad,owner,name,list)=>{
      const {fields,values,key,types,side,slot}=calls.get(name);
      assert.ok(!used.has(name));
      used.add(name);
      const params=list.split(', ');
      assert.equal(params.length,types.length);
      const expanded=values.map(value=>value.replace(/p(\d+)/g,(_,i)=>{
        const borrowed=types[i].startsWith('&Vec');
        assert.match(params[i],borrowed?/^&\w+$/:/^\w+$/);
        return borrowed?params[i].slice(1):params[i];
      }));
      const lines=[pad+owner+'.'+slot+'.push(Change::'+key+' {'];
      for(const [i,field] of fields.entries())
        lines.push(pad+'    '+field+(field===expanded[i]?'':': '+expanded[i])+',');
      lines.push(pad+'});');
      return side?pad+owner+'.'+slot+'.push('+expanded[0]+');':lines.join('\n');
    });
  assert.equal(used.size,calls.size);
  return {old:{[body]:code.slice(0,start),[caller]:previous},calls};
}

export function recordingFlow(bind,kappa,decoder,plans,source,receipt,lineage=receipt){
  const {runtime,equivalence}=decoder.execution;
  const rule=equivalence.substitutions.successors;
  assert.equal(rule.relation,'causal product');
  const {effects,records}=rule.domain;
  const frontier=equivalence.substitutions.frontier;
  const original=frontier?recover(kappa,frontier,source,receipt):source[caller];
  const {calls,old}=unpack({...source,[caller]:original},rule.domain,runtime);
  const digest=values=>Object.fromEntries(Object.entries(values).map(([k,v])=>[k,kappa(Buffer.from(v))]));
  const before=digest(old),after=digest({[body]:source[body],[caller]:source[caller]});
  assert.deepEqual(receipt.witness.recording,{before,after,resolution:rule.resolution});
  // An independently projected writer may predate the current boot
  // class. Bind its physical authority before consuming that lineage.
  assert.equal(lineage.modelKappa,receipt.modelKappa);
  assert.equal(lineage.root,receipt.root);
  assert.deepEqual(lineage.witness.recording,receipt.witness.recording);
  for(const path of [body,caller])assert.equal(lineage.artifacts[path],receipt.artifacts[path]);
  const files=readdirSync('checks').map(d=>'checks/'+d+'/continuation.json').filter(file=>existsSync(file));
  const byDigest=new Map(files.map(file=>[kappa(readFileSync(file)),file]));
  assert.equal(byDigest.size,files.length,'ambiguous continuation evidence');
  function evidence(address){
    assert(byDigest.has(address),'missing continuation evidence');
    return JSON.parse(read(byDigest.get(address)));
  }
  const origin=evidence(rule.evidence);
  for(const path of [body,caller]){
    assert.equal(before[path],origin.artifacts[path]);
    assert.equal(after[path],receipt.artifacts[path]);
  }
  assert.deepEqual(lineage.witness.members.filter(v=>!v.captured).map(v=>v.contract),
    origin.witness.members.map(v=>v.contract));
  // A platform substitution need not replace an independent state writer.
  // Recover the exact captured class from the authenticated reader lineage.
  const expected=[lineage.continuation];
  for(const address of equivalence.substitutions.platform?.evidence??[]){
    const prior=evidence(address);
    if(!prior.witness.recording)continue;
    assert.deepEqual(prior.witness.recording,receipt.witness.recording);
    for(const path of [body,caller])assert.equal(prior.artifacts[path],after[path]);
    assert(!expected.includes(prior.continuation),'repeated captured predecessor');
    expected.push(prior.continuation);
  }
  assert.deepEqual(lineage.witness.members.filter(v=>v.captured).map(v=>v.contract),expected);
  const seed=bind('record.model',{authority:decoder.modelKappa,rule},['continuity.recording']);
  const trace=[],addresses=new Map(),operations=new Map();
  const ids=Object.keys(plans).filter(k=>plans[k].successors.length).sort();
  assert.deepEqual(Object.keys(runtime.successors).sort(),ids);
  for(const name of ids){
    const graph=plans[name];
    const record=records[name===runtime.sequence.prelude?name:runtime.sequence.steps[name]];
    let parent=seed;
    const rows=[];
    for(const edge of graph.successors){
      const slot=graph.inputs[edge.input],value=graph.plan[edge.step];
      const op=JSON.parse(value.meaning).primitive;
      const action=record.bindings[name][op],effect=effects[action];
      assert.equal(slot.kind,'state');
      assert.equal(slot.type,value.type);
      assert.equal(slot.type,effect.state);
      assert.equal(value.operation,effect.operation);
      const operands=runtime.successors[name][op];
      assert.deepEqual(operands,effect.operands);
      const occurrence=[name,slot.index,edge.step,slot.key,value.key,value.operation,value.sources,action,operands];
      trace.push(occurrence);
      parent=bind('record.effect.'+trace.length,occurrence,[parent]);
      rows.push({input:slot.index,action,target:effect.realization.target,args:operands});
    }
    assert.equal(new Set(rows.map(a=>a.input)).size,rows.length);
    assert.equal(new Set(rows.map(a=>a.target)).size,rows.length);
    operations.set(name,rows);
    addresses.set(name,parent);
  }
  const products=[],ends=[];
  for(const {key,ownership,types} of calls.values()){
    const {selector,base,refinements,payload,guards}=records[key];
    const actions=operations.get(base);
    const branches=refinements.map(({program,when})=>{
      const complete=operations.get(program);
      const prefix=complete.slice(0,actions.length);
      assert.deepEqual(prefix,actions);
      const suffix=complete.slice(prefix.length);
      assert.ok(suffix.length);
      return {when,suffix,extra:suffix.flatMap(a=>a.args)};
    });
    const fields=[...actions.flatMap(a=>a.args),...branches.flatMap(b=>b.extra)];
    const columns=ownership.map(({field,kind})=>({
      field,mode:kind,shape:runtime.changes[key][field],parts:payload[field].parts
    }));
    assert.deepEqual([...fields].sort(),columns.map(c=>c.field).sort());
    products.push({key,selector,columns,fields,actions,branches,guards});
    const inputs=[base,...refinements.map(r=>r.program)].map(k=>addresses.get(k));
    const packing=bind('record.product.'+products.length,{key,ownership,types,columns},inputs);
    ends.push(bind('record.replay.'+products.length,{selector,actions,branches,guards},[packing]));
  }
  const bytes=Buffer.from(JSON.stringify([trace,products,Object.keys(effects).sort().map(k=>[k,effects[k]])]));
  assert.equal(kappa(bytes),rule.resolution);
  return bind('record.verified',{before,after,resolution:rule.resolution},ends);
}

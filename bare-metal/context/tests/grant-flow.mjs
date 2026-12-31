// Independent translation validation. Recover the cut operands from the
// linked Rust units, then erase only the checked grant terms to obtain
// the exact prior causal program. No imports from the region compiler.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
const method='.local/system/frontier.rs',unit='.local/system/grants.rs';

export function erase(body){
  const sub=(pattern,text)=>{
    assert.equal(body.match(pattern)?.length,1,'absent or ambiguous admission site');
    body=body.replace(pattern,text);
  };
  sub(/f\.reserve=f\.reserve\.saturating_add\(per_position\.saturating_mul\(self\.history\.len\(\)-first\)\);/g,
      'f.reserve=per_position.saturating_mul(self.history.len()-first);');
  sub(/let mut f=Frontier::new\(db\);f\.reserve=grant\.held;/g,'let mut f=Frontier::new(db);');
  sub(/fn generate\(&mut self,grant:context::Grant,db:/g,'fn generate(&mut self,db:');
  sub(/pending\.len\(\)\.min\(grant\.width\(pending\.len\(\)\)\)/g,'pending.len().min(context::batch())');
  sub(/let added=ids\.len\(\)-prior;\n        let grant=match context::prepare\(added,count,live,prior,self\.states\.iter_mut\(\)\.map\(\|s\|&mut s\.memory\)\)\{Ok\(g\)=>g,Err\(reason\)=>\{db\.paths=paths;return Err\(reason\)\}\};/g,'let added=ids.len()-prior;');
  sub(/last=self\.generate\(grant,db,/g,'last=self.generate(db,');
  sub(/->Result<Option<usize>,&'static str>\{\n        let grant=context::prepare\(ids\.len\(\),limit,self.history.len\(\),self.history.len\(\),self\.states\.iter_mut\(\)\.map\(\|s\|&mut s\.memory\)\)\?;\n        Ok\(self\.generate\(grant,db,ids,limit,life,emit,None\)\)/g,
    '->Option<usize>{\n        self.generate(db,ids,limit,life,emit,None)');
  sub(/let mut fresh=Sequence::new\(\);\n                for \(former,next\) in self\.states\.iter_mut\(\)\.zip\(&mut fresh\.states\)\{former\.memory\.clear\(\);core::mem::swap\(&mut former\.memory,&mut next\.memory\);\}\n                \*self=fresh;/g,'*self=Sequence::new();');
  return body;
}

// Parse the linked typed method calls back into ordered guard, horizon
// and extent terms. No evaluation of source text and no emitter imports.
function writesOf(lines){
  const fields={EMBEDDING_KERNEL:'embeddingKernel',EMBEDDING_NGRAM:'ngram',
    ROW:'kvPair',ATTENTION_IDX:'indexWidth',H:'h',STREAMS:'streams',GROUPS:'groups',
    KERNEL:'kernel',INNER:'inner',D:'d'};
  function parse(input){
    const consume=re=>{
      const m=re.exec(input);
      assert.ok(m,'unexpected dimension '+input);
      input=input.slice(m[0].length);
      return m[1];
    };
    function term(){
      const word=consume(/^([A-Z_]+)/);
      assert.ok(Object.hasOwn(fields,word));
      let left=fields[word];
      while(input.startsWith('.')){
        const op=consume(/^\.checked_(sub|add|mul)\(/);
        if(op==='sub'){
          consume(/^1/);
          left=['past',left];
        }else{
          left=[op,left,term()];
        }
        consume(/^\)\?/);
      }
      return left;
    }
    const out=term();
    assert.equal(input,'');
    return out;
  }
  return lines.map(line=>{
    const [,guard,method,period,width]=/^    if (\$condition|!?\$kind)\{\$plan\.(window|groups|index)\(([^,]+),([^,]+)\)\?;\}$/.exec(line);
    const condition={'$condition':'conditional','$kind':true,'!$kind':false}[guard];
    const kind={window:'window',groups:'orderedPair',index:'indexUpdate'}[method];
    if(method!=='window')assert.equal(period,'$group');
    return [condition,kind,method==='window'?parse(period):null,parse(width)];
  });
}
function binary(t){
  if(!Array.isArray(t))return t;
  const [op,a,...rest]=t;
  if(op==='past'){assert.equal(rest.length,0);return [op,binary(a)]}
  return rest.reduce((x,y)=>[op==='times'?'mul':op,x,binary(y)],binary(a));
}

export function lift(source,writes){
  const lines=source.split('\n');
  assert.ok(writes.length);
  assert.deepEqual(writesOf(lines.splice(2,writes.length)),writes.map(w=>[
    w.selector,w.realization.kind,binary(w.realization.extent??null),binary(w.capacity)]));
  source=lines.join('\n');
  const collected={};
  const replace=source.replace(/cut\((1|demand),available,(0usize(?:\.checked_add\(\w+\)\.ok_or\("capacity"\)\?)*),(0usize(?:\.checked_add\(\w+\)\.ok_or\("capacity"\)\?)*)\)/g,
    (_,width,fixed,rate)=>{
      const terms=s=>Array.from(s.matchAll(/checked_add\((\w+)\)/g),m=>m[1].replace(/_WORKSPACE$/,'').toLowerCase());
      const names=terms(rate);
      const mode=width==='1'?'predict':names[0];
      assert(!Object.hasOwn(collected,mode));
      collected[mode]=[{fixed:terms(fixed),rate:names}];
      return '@'+mode;
    });
  // Check operator order and refusal edges, including both equality cases,
  // checked overflow, and the zero-rate branch of division.
  assert.equal(replace,`#[allow(unused_macros)]
macro_rules! successor_charges {($plan:ident,$condition:ident,$kind:ident,$group:ident)=>{{
}}}
pub fn initial_extent(kind:bool,inner:usize,d:usize)->Result<usize,&'static str>{
    match kind{
        true=>inner.checked_mul(d).ok_or("capacity"),
        _=>Ok(0),
    }
}
#[derive(Clone,Copy,Debug)]
pub struct Grant{advance:usize,observe:usize,pub held:usize}
fn cut(n:usize,available:usize,fixed:usize,rate:usize)->usize{
    let Some(room)=available.checked_sub(fixed) else{return 0};
    match room.checked_div(rate){Some(k)=>n.min(k),None=>n}
}
impl Grant{
    pub fn width(self,n:usize)->usize{
        if n<=self.observe{n}else if self.observe==0{0}else{self.advance.min(n-1)}
    }
}
pub fn cover(n:usize,limit:usize,available:usize,transport:usize,scores:usize)->Result<Grant,&'static str>{
    let demand=n.max(usize::from(limit>1));
    if limit==0||@predict==0{return Err("capacity")}
    let g=Grant{held:0,advance:@advance,observe:@observe};
    if demand>0&&g.width(demand)==0{return Err("capacity")}
    Ok(g)
}
`);
  return collected;
}

export function grantFlow(bind,kappa,decoder,files,receipt){
  const {grants,frontier}=decoder.execution.equivalence.substitutions;
  const {domain,evidence,bindings,relation}=grants;
  assert.equal(relation,'ordered positive cover');
  const archived=readdirSync('checks').map(d=>'checks/'+d+'/continuation.json')
    .filter(f=>existsSync(f)&&kappa(readFileSync(f))===evidence);
  assert.equal(archived.length,1);
  const previous=JSON.parse(readFileSync(archived[0]));
  const digest=x=>kappa(Buffer.from(x));
  assert.equal(previous.modelKappa,receipt.modelKappa);
  assert.equal(previous.continuation,receipt.continuation);
  const actual={...receipt.artifacts};
  assert.equal(digest(files[method]),actual[method]);
  actual[method]=digest(erase(files[method]));
  assert.equal(digest(files[unit]),actual[unit]);
  assert.deepEqual(receipt.witness.grant,{domain,evidence,bindings,unit:actual[unit]});
  delete actual[unit];
  assert.deepEqual(Object.keys(bindings).sort(),['src/chat.rs','src/context.rs','src/image.rs','src/transition.rs']);
  for(const [path,[before,after]] of Object.entries(bindings)){
    assert.equal(digest(files[path]),after);
    assert.equal(actual[path],after);
    actual[path]=before;
  }
  assert.deepEqual(actual,previous.artifacts);
  const {repeat,last,readout,delivery,cuts,resolution}=domain;
  assert.equal(resolution,frontier.resolution);
  assert.equal(readout,frontier.domain.readout.grant);
  assert.deepEqual(delivery,{borrow:'resolve',unresolved:'added',release:'release'});
  assert.deepEqual(decoder.execution.runtime.sequence.terminal,{[repeat]:'state_only',[last]:'stage_output'});
  const {evolution,equivalence}=decoder.execution;
  const [initial]=domain.initial;
  assert.equal(domain.initial.length,1);
  const carrier=equivalence.substitutions.successors.domain.records[initial.name];
  assert.equal(carrier.selector,true);
  assert.equal(initial.selector,carrier.selector);
  assert.equal(evolution.initial,'positiveZero');
  assert.equal(initial.initial,evolution.initial);
  assert.equal(evolution.ownership,'exclusiveRows');
  const row=carrier.payload[initial.origin];
  assert.deepEqual(row.parts,[evolution.retain.row]);
  assert.deepEqual(initial.shape,[...row.domain,'d']);
  assert.deepEqual(initial.shape,['f32','inner','d']);
  const {records,effects}=equivalence.substitutions.successors.domain;
  const publication=[];
  for(const {selector,bindings,payload} of Object.values(records)){
    for(const key of new Set(Object.values(bindings).flatMap(b=>Object.values(b)))){
      const {operation,state,realization,operands}=effects[key];
      if(!['window','orderedPair','indexUpdate'].includes(realization.kind))continue;
      const {mode,domain:[type,width]}=payload[operands[0]];
      const capacity=mode==='move'?['add',width,initial.shape[1]]:width;
      publication.push({operation,state,selector,realization,type,capacity});
    }
  }
  assert.deepEqual(domain.writes,publication);
  assert.equal(digest(files['src/transition.rs'].replace(
    'f.reserve.saturating_add(workspace.saturating_mul(count))','workspace.saturating_mul(count)')),
    bindings['src/transition.rs'][0]);
  assert.deepEqual(lift(files[unit],publication),cuts);
  assert.deepEqual(cuts,{[repeat]:[{fixed:['transport'],rate:[repeat]}],
    [last]:[{fixed:['transport'],rate:[last]}],predict:[{fixed:['transport','scores'],rate:[]}]});
  const start=bind('grant.inventory',{evidence,bindings,delivery,initial,publication},['frontier.closed','continuity.resolve']);
  const edges=Object.entries(cuts).map(([key,live])=>bind('grant.interval.'+key,{key,live},[start]));
  return bind('grant.ordered',receipt.witness.grant,edges);
}

// Recover the unresolved interval, partition and terminal cut directly
// from guest events. No numerical block counts or workload constants.
export function disclosures(trace,page,scores,rates){
  const single=(s,re)=>{
    const found=Array.from(s.matchAll(re));
    assert.equal(found.length,1,'missing or repeated '+re.source);
    return found[0].slice(1).map(Number);
  };
  const [base,end]=single(trace,/^BOOT .* heap (\d+) limit (\d+)$/gm);
  const frames=[];
  let fresh=true;
  for(const chunk of trace.split(/^SETTLED \d+ Ready$/m)){
    if(/^RESET$/m.test(chunk))fresh=true;
    if(!/^GRANT |^CONTINUATION |^frontier /m.test(chunk))continue;
    const [n,free,dma,readout,a,b]=single(chunk,
      /^GRANT suffix (\d+) available (\d+) transfer (\d+) scores (\d+) result Ok\(Grant \{ advance: (\d+), observe: (\d+), held: 0 \}\)$/gm);
    const [prior,suffix]=single(chunk,/^CONTINUATION reused (\d+) added (\d+)$/gm);
    assert.equal(n,suffix);
    assert.equal(dma,page);
    assert.equal(readout,scores*Float32Array.BYTES_PER_ELEMENT);
    assert.ok(chunk.indexOf('GRANT ')<chunk.indexOf('CONTINUATION '));
    const [physical,unresolved]=single(chunk,/^BACKING physical (\d+) unresolved (\d+)$/gm);
    const [requested,growth]=single(chunk,/^SUCCESSORS live (\d+) growth (\d+)$/gm);
    assert.equal(requested,n);
    assert.ok(!n||growth>0);
    assert.ok(physical<=end-base&&free+unresolved+growth===physical&&free>=readout+dma);
    assert.ok(chunk.indexOf('BACKING ')<chunk.indexOf('GRANT '));
    if(prior>0||!n)assert.equal(unresolved,0);
    if(fresh&&n)assert.ok(unresolved>0);
    else assert.equal(unresolved,0);
    fresh=false;
    const rows=Array.from(chunk.matchAll(/^frontier (\d+)\.\.(\d+) stages /gm),m=>m.slice(1).map(Number));
    const outputs=Array.from(chunk.matchAll(/^prediction /gm)).length;
    const [resolved]=single(chunk,/^READOUT resolved (\d+)$/gm);
    assert.ok(outputs>0&&resolved<=outputs);
    const demand=Math.max(n,Number(outputs>1));
    for(const [granted,rate] of [[a,rates.advance],[b,rates.observe]]){
      assert.ok(granted<=demand&&granted*rate+dma<=free);
      if(granted<demand)assert.ok((granted+1)*rate+dma>free,'nonmaximal grant');
    }
    let remaining=n,at=prior;
    for(const [start,finish] of rows){
      assert.equal(start,at);
      const count=finish-start;
      assert.ok(count>0);
      if(remaining){
        const final=remaining<=b;
        assert.equal(count,final?remaining:Math.min(a,remaining-1));
        remaining-=count;
      }else assert.ok(count===1&&b>=count,'feedback without terminal grant');
      at=finish;
    }
    assert.equal(remaining,0);
    assert.equal(at,prior+n+Math.max(0,outputs-Math.max(1,resolved)));
    const match=Array.from(chunk.matchAll(/^PARTITION \S+ (\[.*\])$/gm));
    assert.equal(match.length,1);
    const [live,occupied,peakLive,peakOccupied,extent,,,refused]=JSON.parse(match[0][1]);
    assert.ok(live<=occupied&&live<=peakLive&&peakLive<=peakOccupied&&occupied<=peakOccupied&&
      peakOccupied<=extent&&extent<=end-base&&!refused);
    frames.push({prior,n,physical,unresolved,growth,free,dma,readout,a,b,rows,outputs,resolved,live,occupied,extent});
  }
  assert.equal(frames.length,(trace.match(/^GRANT /gm)||[]).length);
  return frames;
}

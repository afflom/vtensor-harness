// A closed specialization rule. The inverse exists only if lifting the
// coordinates of both physical programs yields the same ordered accesses.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {platformProgram,processorProgram} from './board.mjs';
import {protocol} from './protocol.mjs';
import {decoderPrograms,emitDecoder,demandAddress} from './scope.mjs';
import {scheduleFold} from './fold.mjs';
import {resolveEffects,effectIdentity} from './successors.mjs';
import {writers,inlineWriters} from './records.mjs';
import {verifyExtraction,projectFrontier,caller,unit,selector,choiceUnit,verifyChoice} from './frontier.mjs';
import * as demandProgram from './resolution.mjs';
import * as ancestryProgram from './ancestry.mjs';
import * as residencyProgram from './residency.mjs';
import {walk} from './walk.mjs';
import {accounting} from './machine.mjs';
import * as dispatch from './execution.mjs';
import * as holds from './holds.mjs';
import * as coordinates from './coordinates.mjs';
import {alphabet} from './alphabet.mjs';
import {integers} from './integer.mjs';
import {factor,residues} from './residues.mjs';
import {codec,stateIdentity} from './continuity.mjs';

const address=(kappa,value)=>kappa(Buffer.from(value));
const indices=n=>Array.from({length:n},(_,i)=>i);

// Read back the emitted subset. N is free. Verify one universal consumer c,
// including the exact nesting of the gain multiplications and narrow joins.
// A packet, never a whole model, bounds the finite part of this comparison.
export function lift(source,evidence,units){
  const lines=source.split('\n');
  let cursor=0;
  function take(re){
    const row=lines[cursor++];
    assert.ok(typeof row==='string'&&re.test(row),'unknown contraction statement at '+cursor);
    return row.match(re).slice(1);
  }
  const counts=new Map(),bodies=new Map(),result=[];
  for(const [tag,{plan}] of evidence){
    counts.set(units.get(tag).basis,plan.segments);
  }
  for(const [basis,n] of counts){
    const [key,value]=take(/^const ([A-Z]+)_GAINS:usize=(\d+);$/);
    assert.equal(key,basis.toUpperCase());assert.equal(+value,n);
  }
  for(const [tag,{id,plan}] of evidence){
    const {groups,width,count}=units.get(tag).residue;
    const {lanes,segments,paired,vectors,span,taps}=plan;
    assert.equal(count,groups*segments);
    assert.equal(width,lanes*segments*taps);
    assert.equal(taps,paired*vectors);
    const program=id.slice('blake3:'.length);
    if(!bodies.has(program)){
      const shape=take(/^const _:\(\)=assert!\(H==(\d+)&&SUMS==(\d+)&&V==H\*(\d+)&&GROUP_SIZE==H\*(\d+)\*(\d+)&&LANES==SUMS\*GROUP_SIZE&&size_of::<Pair>\(\)==GROUP_SIZE\);$/);
      const [name]=take(/^#\[inline\(always\)\] fn residue_([a-f0-9]{64})<const N:usize,const G:usize>\(read:impl Fn\(usize\)->Pair,$/);
      assert.equal(name,program);
      take(/^gains:&\[\[i16;G\];SUMS\],inputs:\[&\[i8;LANES\];N\]\)->\[\[i32;SUMS\];N\]\{$/);
      const [gainWidth]=take(/^assert_eq!\(G,(\d+)\);let mut acc=\[residue_zero\(\);N\];$/);
      const symbolic=lines[cursor].startsWith('for ');
      function readGroup(g){
        if(symbolic){
          const [extent]=take(/^for g in 0\.\.(\d+)\{let w=read\(g\);for c in 0\.\.N\{$/);
          assert.equal(+extent,groups);
          take(/^let x=&inputs\[c\]\.as_chunks::<GROUP_SIZE>\(\)\.0\[g\];$/);
        }else{
          const [read]=take(/^\{let w=read\((\d+)\);for c in 0\.\.N\{$/);
          assert.equal(+read,g);
        }
        const updates=[];
        while(lines[cursor]?.startsWith('residue_mac(')){
          const [expression,multiplier]=take(/^residue_mac\(&mut acc\[c\],(.+),gains(.*)\);$/);
          const gain=multiplier.match(symbolic?/^\[g\]\[(\d+)\]$/:/^\.as_flattened\(\)\[(\d+)\]$/);
          assert.ok(gain);
          let rest=expression;
          function product(){
            if(rest.startsWith('residue_join(')){
              rest=rest.slice('residue_join('.length);
              const left=product();
              assert.equal(rest[0],',');rest=rest.slice(1);
              const right=product();
              assert.equal(rest[0],')');rest=rest.slice(1);
              return [left,right];
            }
            const leaf=rest.match(symbolic?
              /^residue_pair\(w\[(\d+)\],&x\[(\d+)\*V\.\.\]\)/:
              /^residue_pair\(w\[(\d+)\],&inputs\[c\]\[(\d+)\.\.\]\)/);
            assert.ok(leaf,'unbound ordered product');
            rest=rest.slice(leaf[0].length);
            return {vector:+leaf[1],activation:symbolic?g*width+(+leaf[2])*paired*lanes:+leaf[2]};
          }
          const tree=product();
          assert.equal(rest,'');
          updates.push({gain:(symbolic?g*segments:0)+Number(gain[1]),tree});
        }
        return updates;
      }
      const begin=cursor;
      const visits=indices(groups).map(g=>{
        if(symbolic)cursor=begin;
        const updates=readGroup(g);
        if(!symbolic)take(/^\}\}$/);
        return updates;
      });
      take(symbolic?/^\}\}acc\.map\(residue_finish\)\}$/:/^acc\.map\(residue_finish\)\}$/);
      bodies.set(program,{visits,shape:shape.map(Number),gainWidth:+gainWidth});
    }
    const body=bodies.get(program);
    assert.deepEqual(body.shape,[lanes,groups,paired,taps,segments]);
    assert.equal(body.gainWidth,segments);
    // Recover the required updates by partitioning the flat input. A
    // multiplier boundary always terminates the current subtotal.
    const expected=indices(groups).map(g=>{
      const updates=[];
      const block=lanes*paired;
      for(let start=g*width;start<(g+1)*width;){
        const gain=Math.floor(start*count/(groups*width));
        const stop=Math.min((gain+1)*width/segments,start+span*block);
        const leaves=[];
        for(;start<stop;start+=block)leaves.push({activation:start,vector:(start%width)/block});
        updates.push({gain,tree:leaves.reduce((a,b)=>[a,b])});
      }
      return updates;
    });
    assert.deepEqual(body.visits,expected,'coordinate or ordered update changed');
    result.push({tag,graph:plan.graph,subtotal:plan.subtotal,...body});
  }
  take(/^#\[inline\(always\)\] fn residue_product<const KIND:u32,const N:usize,const G:usize>\($/);
  take(/^read:impl Fn\(usize\)->Pair,gains:&\[\[i16;G\];SUMS\],inputs:\[&\[i8;LANES\];N\]\)->\[\[i32;SUMS\];N\]\{$/);
  take(/^match KIND\{$/);
  for(const [wire,{id}] of evidence){
    const [tag,name]=take(/^(\d+)=>residue_([0-9a-f]{64})\(read,gains,inputs\),$/);
    assert.equal(+tag,wire);assert.equal('blake3:'+name,id);
  }
  take(/^_=>unreachable!\(\)\}\}$/);
  take(/^$/);assert.equal(cursor,lines.length);
  return result;
}

function precedent(evidence,kappa){
  const matches=readdirSync('checks').map(name=>'checks/'+name+'/continuation.json')
    .filter(path=>existsSync(path)&&kappa(readFileSync(path))===evidence);
  assert.equal(matches.length,1,'missing or ambiguous predecessor evidence');
  return matches[0];
}

// Invert a certified physical substitution. The historical receipts bind
// the producer and its boot readers, never the authorized state key. Replay
// the processor projection under each original stamp, in lineage order.
function platformBinding(rule,identity,kappa){
  const {evidence,bindings,...law}=rule;
  assert.deepEqual(law,{relation:'sealed boot view',preserve:[
    'configuration','affinities','devices','payload','stack ownership','causal successor']});
  const files=['src/runtime.rs','src/team.rs'];
  assert.deepEqual(Object.keys(bindings).sort(),files);
  assert.ok(Array.isArray(evidence)&&evidence.length&&new Set(evidence).size===evidence.length);
  const read=name=>JSON.parse(readFileSync(name));
  const current=read('system/board.json').admission.prismModel;
  const execution=current.facets.desiredState.execution;
  assert.equal(identity,current.modelKappa);
  const linked=address(kappa,platformProgram({modelKappa:identity,execution}));
  const predecessors=[];
  let expected,certified;
  for(const item of evidence){
    const path=precedent(item,kappa);
    const old=read(path.replace(/continuation[.]json$/,'board.json')).admission.prismModel;
    const {artifacts,witness}=read(path);
    assert.deepEqual(old.facets.authorization,current.facets.authorization);
    assert.deepEqual(old.facets.uml,current.facets.uml,'different transition relation');
    assert.deepEqual(old.facets.desiredState.execution.protocol,execution.protocol,'different protocol paths');
    assert.deepEqual(old.facets.desiredState.execution.memory,execution.memory);
    // Replay the actual projection present at each physical transition.
    // Compiler-only changes preserve the reader and the full sealed view.
    const view=Object.hasOwn(old.facets.desiredState.execution,'bankProjection');
    const project=view?platformProgram:processorProgram;
    if(view)for(const key of ['bank','bankProjection'])
      assert.deepEqual(old.facets.desiredState.execution[key],execution[key],'changed bank');
    const {dispatch,...base}=execution;
    const joined=Object.hasOwn(old.facets.desiredState.execution,'dispatch');
    if(joined)assert.deepEqual(old.facets.desiredState.execution.dispatch,dispatch);
    const stamp=address(kappa,project({modelKappa:old.modelKappa,execution:joined?execution:base}));
    assert.equal(stamp,artifacts['.local/system/platform.rs'],'processor behavior changed');
    if(predecessors.length)assert.equal(stamp,expected,'disconnected boot lineage');
    const readers={};
    for(const file of files){
      const current=kappa(readFileSync(file));
      assert.equal(bindings[file][1],current);
      const prior=certified?certified[predecessors.length-1].readers[file]:bindings[file][0];
      assert.equal(artifacts[file],prior,'unverified physical reader');
      readers[file]=artifacts[file];
    }
    assert.ok(identity!==old.modelKappa&&!predecessors.some(p=>p.stamp===stamp));
    if(!predecessors.length){
      certified=witness.platform.predecessors;
      assert.equal(certified.length+1,evidence.length,'incomplete boot lineage');
    }else assert.deepEqual(certified[predecessors.length-1],{identity:old.modelKappa,stamp,readers});
    predecessors.push({identity:old.modelKappa,stamp,readers});
    expected=witness.platform?.predecessors
      ?witness.platform.predecessors[0].stamp:witness.platform?.prior;
  }
  assert.equal(expected,undefined,'missing ancestor');
  return {linked,predecessors,bindings};
}

// A physical substitution may change only the admitted allocator and
// the derived tariff. The historical receipt supplies their identities,
// never an authorizing continuation key.
export function incidence(kappa,bits,evidence){
  const path=precedent(evidence,kappa);
  const prior=JSON.parse(readFileSync(path));
  const before=readFileSync(path.replace(/continuation[.]json$/,'arena.rs'));
  assert.equal(kappa(before),prior.artifacts[coordinates.adapter],'unbound coordinate origin');
  return coordinates.instantiate(kappa,bits,evidence,prior,readFileSync(coordinates.adapter));
}

export function execution(kappa,x,evidence){
  const path=precedent(evidence,kappa);
  const old=JSON.parse(readFileSync(path));
  assert.equal(old.modelKappa,x.provider);
  const prior=old.artifacts[dispatch.adapter];
  assert.equal(kappa(readFileSync(path.replace(/continuation[.]json$/,'projection.rs'))),prior,'unbound execution origin');
  return dispatch.instantiate(kappa,x,evidence,prior,kappa(readFileSync(dispatch.adapter)));
}

export function lending(kappa,access,evidence,source){
  const path=precedent(evidence,kappa);
  const prior=JSON.parse(readFileSync(path)).artifacts[holds.adapter];
  const before=readFileSync(path.replace(/continuation[.]json$/,'resident.rs'));
  assert.equal(kappa(before),prior,'unbound lending origin');
  return holds.instantiate(kappa,access,evidence,prior,source??readFileSync(holds.adapter));
}

function placementBinding(rule,storage,kappa,columns){
  const {inputs,linked,evidence,...law}=rule;
  assert.deepEqual(law,{relation:'verified extent partition',preserve:[
    'authorized pages','ordered bytes','exclusive write','verified before publication','successor']});
  const charges='.local/system/costs.rs',owner='src/arena.rs';
  assert.deepEqual(linked,{[charges]:address(kappa,accounting(storage)+'\n'),
    [owner]:columns.prior},'unauthorized placement input');
  const prior=JSON.parse(readFileSync(precedent(evidence,kappa)));
  assert.deepEqual(inputs,{[owner]:prior.artifacts[owner],[charges]:prior.artifacts[charges]},
    'foreign predecessor implementation');
  return {inputs,linked};
}

// Require the same linked update, release barrier and carrier ABI that
// established the ordered execution. A new lowering needs fresh evidence.
function foldBinding(program,rule,kappa){
  const {domain,evidence,...relation}=rule;
  assert.deepEqual(relation,{relation:'ordered prefix'});
  const proof=JSON.parse(readFileSync(precedent(evidence,kappa)));
  const {source}=scheduleFold(program.runtime.mixture,domain,program.ordered);
  const required=Object.fromEntries(['mixture','release','maps'].map(key=>{
    const path='.local/system/'+key+'.rs';
    const expected=proof.artifacts[path];
    assert.match(expected,/^blake3:[0-9a-f]{64}$/);
    return [path,expected];
  }));
  assert.equal(address(kappa,source),required['.local/system/mixture.rs'],'unauthorized ordered calls');
  return required;
}

function scopeBinding(program,rule,kappa,models){
  const {domain,evidence,resolution,observations,...relation}=rule;
  assert.deepEqual(relation,{relation:'result demand'});
  assert.ok(program.equivalence.substitutions.platform.evidence.includes(evidence),
    'detached interface evidence');
  const proof=JSON.parse(readFileSync(precedent(evidence,kappa)));
  assert.equal(proof.modelKappa,program.provider,'changed workload provider');
  const {relations,runtime}=program;
  const programs=decoderPrograms(models,relations,domain,runtime.sequence);
  assert.equal(demandAddress(programs,domain,kappa),resolution,'different result dependencies');
  const source=emitDecoder(programs,relations.ports,relations,domain);
  assert.deepEqual(observations,Object.fromEntries([...programs].map(([name,p])=>[name,p.observation])),
    'different producer or consumer relationships');
  // Reconstruct the original binding of every omitted result. The only
  // difference allowed in a call is erasing an unobserved passive value.
  // An omitted argument, consumer, operation or permission changes the seal.
  let serial=0;
  const prior=source.split('\n').map(line=>{
    if(line.startsWith('macro_rules! '))serial=0;
    return line.replace(/^let (.+?) = /,(_,pattern)=>{
      const bind=pattern.replace(/_v\d+|_/g,name=>{
        const id='_v'+serial++;
        assert.ok(name===id||name==='_','reordered output');
        return id;
      });
      return 'let '+bind+' = ';
    });
  }).join('\n');
  const original=address(kappa,prior);
  assert.equal(original,proof.artifacts['.local/system/workloads.rs'],'unverified capability implementation');
  return {source,programs,domain,original};
}

// Rebind only the two files changed by factoring product construction.
// The body preceding the constructors, and the expanded use sites, must
// independently give the old authenticated bytes. No historical address
// authorizes a continuation on its own.
export function frontierBinding(program,kappa,{plans,producer}){
  const {relation,evidence,domain,resolution,...rest}=program.equivalence.substitutions.frontier;
  assert.deepEqual(rest,{});
  assert.equal(relation,'causal region');
  const path=precedent(evidence,kappa);
  const reference=JSON.parse(readFileSync(path));
  const old=JSON.parse(readFileSync(path.replace(/continuation\.json$/,'recording.json')))[caller];
  assert.equal(reference.modelKappa,program.provider,'foreign traversal authority');
  const previous=address(kappa,old);
  assert.equal(previous,reference.artifacts[caller],'unauthenticated caller');
  const {code,winner,resolution:checked}=projectFrontier(program,plans,kappa);
  assert.equal(checked,resolution,'different causal resolution');
  const count=verifyExtraction(old,producer,code);
  const proof={previous,caller:address(kappa,producer),projection:address(kappa,code),count,resolution};
  const source=readFileSync('checks/branch/selection.rs','utf8');
  const adapter=readFileSync(selector,'utf8');
  const prior=address(kappa,source);
  assert.equal(prior,reference.artifacts[selector],'unauthenticated rank implementation');
  proof.choice={prior,adapter:address(kappa,adapter),unit:address(kappa,winner),
    count:verifyChoice(source,adapter,winner)};
  const physical=projectFrontier(program,plans,kappa,program.equivalence.substitutions.grants.domain);
  assert.equal(winner,physical.winner);
  proof.logical=proof.projection;
  proof.projection=address(kappa,physical.code);
  return {old,code:physical.code,winner,proof};
}

export function recordBinding(program,kappa,{plans,body,producer}){
  const {domain,evidence,resolution,...law}=program.equivalence.substitutions.successors;
  assert.deepEqual(law,{relation:'causal product'});
  const predecessor=program.equivalence.substitutions.walk.evidence;
  const checked=JSON.parse(readFileSync(precedent(predecessor,kappa)));
  assert.equal(checked.modelKappa,program.provider,'different walk authority');
  assert.equal(checked.artifacts['.local/system/machine.rs'],address(kappa,body),'unverified ordered effects');
  const previous=JSON.parse(readFileSync(precedent(evidence,kappa)));
  const plan=resolveEffects(program.runtime,plans,domain);
  assert.equal(effectIdentity(plan,kappa),resolution,'unverified successor graph');
  const methods=writers(plan);
  assert.ok(body.endsWith(methods),'unverified state producer');
  const original=inlineWriters(plan,frontierBinding(program,kappa,{plans,producer}).old);
  const consumer='src/decode.rs',machine='.local/system/machine.rs';
  const before={[consumer]:address(kappa,original),[machine]:address(kappa,body.slice(0,-methods.length))};
  for(const [file,digest] of Object.entries(before))
    assert.equal(previous.artifacts[file],digest,'unproven recording substitution');
  return {before,after:{[consumer]:address(kappa,producer),[machine]:address(kappa,body)},resolution};
}

import {derive as lowerFinite} from './algebra.mjs';
import {derive as specialize} from './cohort.mjs';
function extract(program,rule,kappa,target,relation,archive){
  const {domain,resolution,evidence,...law}=rule;
  assert.deepEqual(law,{relation});
  const path=precedent(evidence,kappa);
  const record=JSON.parse(readFileSync(path));
  assert.equal(record.modelKappa,program.provider,'foreign substitution authority');
  const {adapter}=target;
  const old=readFileSync(path.replace(/continuation\.json$/,adapter.split('/').at(-1)),'utf8');
  const prior=address(kappa,old);
  assert.equal(prior,record.artifacts[adapter],'unverified predecessor '+adapter);
  const current=archive??readFileSync(adapter,'utf8');
  const compiled=target.compile(domain,kappa);
  assert.equal(compiled.resolution,resolution,'unverified derivation '+adapter);
  const count=target.reconcile(old,current,compiled.source,domain,kappa);
  const witness={resolution,prior,adapter:address(kappa,current),unit:address(kappa,compiled.source),count};
  return {source:compiled.source,witness};
}

import * as grants from './grants.mjs';
import * as journal from './journal.mjs';
import * as result from './observation.mjs';
// A physical directory replaces only the upper-bound operation. Validate
// the complete surrounding reader against its admitted predecessor. Rust
// const evaluation proves the directory's rank bounds for the linked runs.
const mapping='src/mapping.rs';
export function ownership(kappa,evidence){
  const path=precedent(evidence,kappa);
  const receipt=JSON.parse(readFileSync(path));
  const before=readFileSync(path.replace(/continuation\.json$/,'mapping.rs'),'utf8');
  const after=readFileSync(mapping,'utf8');
  const marker='// Compile the admitted extent order';
  const [adapter,body,...extra]=after.split(marker);
  assert.ok(body&&!extra.length);
  assert.equal(receipt.artifacts[mapping],address(kappa,before),'different extent reader');
  const expected=before.replace('        Self { payload, intervals }',
    '        assert_eq!(intervals, crate::ROM_INTERVALS);\n        Self { payload, intervals }')
    .replace('self.intervals.partition_point(|&(_, end, _)| end <= at)','ordinal(at)');
  assert.equal(adapter,expected,'changed physical span or authority');
  return {relation:'ordered exclusive extent stops',evidence,reader:mapping,
    prior:receipt.artifacts[mapping],current:address(kappa,after),
    lowering:address(kappa,marker+body)};
}

export function equivalence(program,units,kappa,models){
  const {observation,normal,substitutions:{algebra:candidate,cohort:proof,execution:run,holds:lease,coordinates:columns,ownership:directory,persistence:store,observation:terminal,grants:cover,ancestry:index,residency:rent,products:demand,frontier:process,walk:order,successors:record,scope:access,fold:contraction,platform:stamp,placement,alphabet:packing,...substitutions},...rest}=program.equivalence;
  const algebra=lowerFinite(program,units,kappa,candidate.evidence,precedent(candidate.evidence,kappa));
  assert.deepEqual(candidate,algebra.witness,'unverified indexed placement');
  assert.deepEqual(run,execution(kappa,program,run.evidence),'unverified indexed computation');
  assert.deepEqual(lease,lending(kappa,program.readiness.view.access,lease.evidence,Buffer.from(algebra.before.resident)),'unverified operand scope');
  assert.deepEqual(columns,incidence(kappa,program.continuation.wordBits,columns.evidence),'unverified finite relation');
  assert.deepEqual(directory,ownership(kappa,directory.evidence));
  const publication=journal.check(program,precedent(store.evidence,kappa),kappa);
  const summary=result.check(program,precedent(terminal.evidence,kappa),kappa);
  const grant=grants.compile(program,kappa);
  const parent=JSON.parse(readFileSync(precedent(cover.evidence,kappa)));
  assert.equal(parent.modelKappa,program.provider);
  for(const [path,[before]] of Object.entries(cover.bindings))
    assert.equal(parent.artifacts[path],before,'foreign admission predecessor');
  const cohort=specialize(program,kappa,proof.evidence,precedent(proof.evidence,kappa),algebra.before);
  assert.deepEqual(proof,cohort.witness,'unbound numerical support');
  const products=extract(program,demand,kappa,demandProgram,'ordered demand',cohort.before.products);
  const ancestry=extract(program,index,kappa,ancestryProgram,'interned ancestry');
  const residency=extract(program,rent,kappa,residencyProgram,'shared backing');
  assert.equal(process.relation,'causal region');
  assert.equal(record.relation,'causal product');
  const scope=scopeBinding(program,access,kappa,models);
  const {domain,evidence,resolution,...law}=order;
  assert.deepEqual(law,{relation:'ordered preimage'});
  assert.match(evidence,/^blake3:[0-9a-f]{64}$/);
  const traversal=walk(program.runtime.sequence,program.relations.definitions,scope.programs,
    scope.domain.traversal,domain);
  assert.equal(address(kappa,JSON.stringify([traversal.trace,traversal.source])),resolution,
    'unverified traversal derivation');
  const fold=foldBinding(program,contraction,kappa);
  const platform=platformBinding(stamp,program.runtime.platform,kappa);
  const partition=placementBinding(placement,program.runtime.storage,kappa,columns);
  const words=alphabet(packing,units);
  const packet=integers(program.integer,units,kappa);
  const integer={...packet,source:words.source+packet.source};
  assert.deepEqual(rest,{});
  assert.deepEqual(observation,['authority','contract']);
  assert.equal(normal,'immutable view');
  const basis=program.residues;
  assert.deepEqual(substitutions,{residues:{relation:'finite specialization',axis:basis.coordinates[0],
    preserve:['group','consumer','coefficient','activation','gain','lane','ordered joins','bounds']}});
  const active=residues(basis,units,kappa);
  const abstract=factor(basis,units,kappa);
  const ordered=lift(active.source,active.evidence,units);
  assert.deepEqual(ordered,lift(abstract.source,abstract.evidence,units));
  return {active,abstract,ordered,observation,words,packet,integer,partition,platform,fold,scope,traversal,algebra,cohort,products,residency,ancestry,grant,summary,publication};
}

// Project the class onto its normal form. Every member is recomputed with
// this installation's operands, authority, codec and other executable inputs.
// No recorded digest, version, sample output or external caller grants access.
export function closure(state,units,kappa,canonicalJson,models,sources){
  const {program}=state;
  const artifacts={...state.artifacts};
  const {active,abstract,ordered,observation,words,packet,integer,partition,platform,fold,scope,traversal,algebra,cohort,products,residency,ancestry,grant,summary,publication}=equivalence(program,units,kappa,models);
  const {ownership:directory,coordinates:columns}=program.equivalence.substitutions;
  const {execution:run,holds:lease}=program.equivalence.substitutions;
  for(const step of [algebra,cohort]){
    for(const [file,[before,after]] of Object.entries(step.witness.bindings)){
      assert.equal(artifacts[file],after,'unbound support reader');
      artifacts[file]=before;
    }
    for(const [file,key] of Object.entries(step.witness.projections)){
      assert.equal(artifacts[file],key,'unbound support lowering');
      delete artifacts[file];
    }
  }
  assert.equal(artifacts[run.adapter],run.current,'foreign execution adapter');
  assert.equal(artifacts[run.unit],run.projection,'foreign execution lowering');
  artifacts[run.adapter]=run.prior;
  delete artifacts[run.unit];
  assert.equal(artifacts[lease.adapter],lease.current,'foreign operand reader');
  assert.equal(artifacts[lease.unit],lease.projection,'foreign operand lowering');
  artifacts[lease.adapter]=lease.prior;
  delete artifacts[lease.unit];
  assert.equal(artifacts[columns.adapter],columns.current,'foreign coordinate adapter');
  assert.equal(artifacts[columns.unit],columns.projection,'foreign coordinate lowering');
  artifacts[columns.adapter]=columns.prior;
  delete artifacts[columns.unit];
  assert.equal(artifacts[mapping],directory.current,'unbound extent projection');
  artifacts[mapping]=directory.prior;
  assert.equal(artifacts[journal.unit],publication.current);
  artifacts[journal.unit]=publication.prior;
  for(const [file,[prior,current]] of Object.entries(publication.bindings)){
    assert.equal(artifacts[file],current,'unbound publication');
    artifacts[file]=prior;
  }
  assert.ok(sources.body.startsWith(traversal.source+'\n'),'unbound traversal projection');
  const recording=recordBinding(program,kappa,sources);
  const {proof:frontier,code}=frontierBinding(program,kappa,sources);
  const emitted=address(kappa,result.lower(program,code));
  assert.equal(artifacts[unit],emitted,'unbound observation');
  const observationWitness={...summary,before:frontier.projection,after:emitted};
  artifacts[unit]=frontier.projection;
  for(const [file,[before,after]] of Object.entries(summary.bindings)){
    assert.equal(artifacts[file],after);
    artifacts[file]=before;
  }
  assert.equal(artifacts[unit],frontier.projection,'unbound causal projection');
  // The verified token stream of the extracted methods is preserved. Recompose
  // the original module for state identity only, never for execution.
  const logical={...artifacts,[caller]:frontier.previous};
  delete logical[unit];
  assert.equal(artifacts[grants.unit],grant.witness.unit);
  delete logical[grants.unit];
  for(const [file,[prior,current]] of Object.entries(grant.witness.bindings)){
    assert.equal(artifacts[file],current,'unbound grant adapter');
    logical[file]=prior;
  }
  assert.equal(artifacts[choiceUnit],frontier.choice.unit,'unbound rank projection');
  assert.equal(artifacts[selector],frontier.choice.adapter,'unbound rank adapter');
  logical[selector]=frontier.choice.prior;
  delete logical[choiceUnit];
  for(const [{adapter,unit},{witness}] of [[demandProgram,products],[residencyProgram,residency],[ancestryProgram,ancestry]]){
    assert.equal(artifacts[unit],witness.unit,'unbound projection '+unit);
    assert.equal(artifacts[adapter],witness.adapter,'unbound adapter '+adapter);
    logical[adapter]=witness.prior;
    delete logical[unit];
  }
  for(const [path,id] of Object.entries(recording.after))
    assert.equal(artifacts[path],id,'unbound physical writer');
  const digest=value=>address(kappa,value);
  const field=key=>'.local/system/'+key+'.rs';
  const wire=codec(program.continuation);
  assert.equal(artifacts[field('checkpoint')],digest(codec(program.continuation,observation)),
    'unverified observation binding');
  assert.equal(artifacts[field('residues')],digest(active.source),'unverified specialization');
  const {equivalence:rule,...base}=program;
  assert.equal(artifacts[field('integer')],digest(integer.source),'unverified dictionary placement');
  for(const [file,id] of Object.entries(partition.linked))
    assert.equal(artifacts[file],id,'unverified placement binding');
  assert.equal(artifacts[field('platform')],platform.linked,'unbound platform projection');
  for(const [file,expected] of Object.entries(fold))
    assert.equal(artifacts[file],expected,'unbound ordered reduction');
  assert.equal(artifacts[field('workloads')],digest(scope.source),'unbound scope projection');
  for(const [file,[,current]] of Object.entries(platform.bindings))
    assert.equal(artifacts[file],current,'unbound physical reader');
  const {delivery,...lexical}=base.runtime.lexical;
  // Each stamp carries its actual lexical and observation ABI. Recover
  // the input change from its evidence, independent of how many compiler
  // substitutions have since occurred.
  // Project the consumer paths independently of whether a predecessor
  // called the SDK directly or through the verified finite ABI.
  const board=JSON.parse(readFileSync('system/board.json')).admission.prismModel.facets;
  const {states,initialState:initial,transitions}=board.uml;
  const events=[...new Set(transitions.map(t=>t.event))];
  const cells=states.map(s=>events.map(e=>states.indexOf(transitions.find(t=>t.from===s&&t.event===e)?.to)));
  const projected=protocol({states,events,initial,cells,execution:board.desiredState.execution});
  assert.equal(artifacts[field('protocol')],digest(projected),'unbound transition implementation');
  // Before direct instruction selection, both hosts used the same
  // checked word projection. Recover it from the current native binding.
  const targetStart=projected.indexOf('#[cfg('),portable=projected.indexOf('#[inline(never)]',targetStart);
  assert.ok(targetStart>=0&&portable>targetStart);
  const sharedProtocol=projected.slice(0,targetStart)+projected.slice(portable);
  const previousProtocol=projected.slice(0,projected.indexOf('const _:'))+
    projected.slice(projected.indexOf('impl State {')).replaceAll('*self=resolve(*self,','self.step(');
  const history=rule.substitutions.platform.evidence.map((key,index)=>{
    const path=precedent(key,kappa);
    const receipt=JSON.parse(readFileSync(path));
    const model=JSON.parse(readFileSync(path.replace(/continuation[.]json$/,'decoder.json'))).admission.prismModel;
    const x=model.facets.desiredState.execution;
    const stamp=platform.predecessors[index];
    assert.equal(x.runtime.platform,stamp.identity);
    const workload=receipt.artifacts[field('workloads')],controller=receipt.artifacts[field('protocol')];
    assert.equal(workload,x.equivalence.substitutions.scope?.observations?digest(scope.source):scope.original,
      'different predecessor workload');
    assert.ok([previousProtocol,sharedProtocol,projected].some(p=>controller===digest(p)),'different predecessor transitions');
    if(x.runtime.lexical.delivery)assert.deepEqual(x.runtime.lexical,base.runtime.lexical);
    return {path,receipt,workload,controller,stamp:stamp.stamp,delivered:!!x.runtime.lexical.delivery};
  });
  const predecessor=history.find(h=>!h.delivered);
  assert(predecessor,'missing lexical predecessor');
  const archive=predecessor.path;
  const old=JSON.parse(readFileSync(archive));
  const published=JSON.parse(readFileSync(archive.replace(/continuation[.]json$/,'decoder.json'))).admission.prismModel;
  const original=published.facets.desiredState.execution;
  assert.equal(old.artifacts[field('platform')],predecessor.stamp);
  assert.deepEqual(original.runtime.lexical,lexical,'incompatible lexical contract');
  assert.deepEqual(original.relations.lexical,base.relations.lexical,'different vocabulary');
  const {domain,quotient,bindings}=delivery;
  const ingress={quotient,domain:digest(canonicalJson(domain)),bindings};
  const replaced={};
  const adapters=['src/chat.rs','src/lex.rs','src/direct.rs','src/image.rs',field('partition')];
  assert.deepEqual(Object.keys(bindings).sort(),adapters.sort());
  for(const file of adapters){
    const [prior,current]=bindings[file];
    assert.equal(prior,old.artifacts[file],'wrong predecessor input');
    assert.equal(current,logical[file],'wrong ingress projection');
    if(file.startsWith('src/'))assert.equal(state.artifacts[file],kappa(readFileSync(file)));
    replaced[file]=prior;
  }
  const readers=new Map(platform.predecessors.map(p=>[p.stamp,p.readers]));
  readers.set(platform.linked,{});
  function instantiate(law,source,product,prior,stamp,captured=false){
    const {selection,...storage}=base.runtime.storage;
    const current=stamp===platform.linked||history.some(row=>row.stamp===stamp&&row.delivered);
    const {workload,controller}=stamp===platform.linked?
      {workload:artifacts[field('workloads')],controller:artifacts[field('protocol')]}:history.find(row=>row.stamp===stamp);
    const runtime={...base.runtime,lexical:current?base.runtime.lexical:lexical,
      storage:prior?storage:base.runtime.storage};
    const placement=prior?partition.inputs:partition.linked;
    const dictionary=digest(product);
    const projection=digest(source);
    const contract=stateIdentity({...state,program:{...base,runtime,residues:law},
      artifacts:{...logical,[field('workloads')]:workload,[field('protocol')]:controller,...(current?{}:replaced),...(captured?{}:recording.before),...readers.get(stamp),...placement,[field('platform')]:stamp,[field('checkpoint')]:digest(wire),[field('residues')]:projection,[field('integer')]:dictionary}},
      kappa,canonicalJson);
    return {contract,projection,dictionary,prior,platform:stamp,captured};
  }
  // Invert placement, dictionary packing and ordered coordinates successively.
  const normal=instantiate(base.residues,active.source,integer.source,false,platform.linked,true);
  // Earlier stamps that precede delivery supplied both the recorded
  // boundary state and the original state-only traversal. Later stamps
  // supplied only the recorded boundary. Never form a cartesian product
  // of historically unrelated physical choices.
  const lineage=history.flatMap(({stamp,delivered})=>{
    const rows=[];
    if(delivered||stamp===predecessor.stamp)
      rows.push(instantiate(base.residues,active.source,integer.source,false,stamp,true));
    if(!delivered)rows.push(instantiate(base.residues,active.source,integer.source,false,stamp));
    return rows;
  });
  const first=lineage.at(-1).platform;
  const members=[normal,...lineage,
    instantiate(base.residues,active.source,integer.source,true,first),
    instantiate(base.residues,active.source,packet.source,true,first),
    instantiate(abstract.law,abstract.source,packet.source,true,first)];
  const continuation=normal.contract;
  const contracts=[...new Set(members.map(m=>m.contract))].sort();
  const cases=contracts.map(c=>'['+[...Buffer.from(c.slice(7),'hex')].join(',')+']');
  // Lower finite set membership. Failure occurs before the first causal
  // field is read. The producer field is never rewritten by this projection.
  const guard=['pub fn resolve_contract(observed:Kappa)->Kappa{',
    'assert!(matches!(observed,'+cases.join('|')+'),"different model contract");',
    'report!("PREDECESSOR {}",blake3::Hash::from_bytes(observed).to_hex());',
    'CONTINUATION_ID','}',''].join('\n');
  const witness={algebra:algebra.witness,cohort:cohort.witness,execution:run,lease,columns,directory,publication,delivery:observationWitness,grant:grant.witness,ingress,ancestry:ancestry.witness,residency:residency.witness,products:products.witness,frontier,recording,rule:digest(canonicalJson(rule)),ordered:digest(canonicalJson(ordered)),
    entries:words.plans,platform,wire:digest(wire),members,normal:continuation,guard:digest(guard)};
  return {continuation,witness,guard};
}

import * as execution from './execution.mjs';
import * as holds from './holds.mjs';
import * as coordinates from './coordinates.mjs';
import {physical} from './observation.mjs';
import {linkEvents} from './frontier.mjs';
import {equivalence,recordBinding,frontierBinding} from './equivalence.mjs';
import {evolution,heads} from './evolution.mjs';
import {streams} from './streams.mjs';
import {scalars} from './scalars.mjs';
import {activationPrograms} from './packets.mjs';
import {representations} from './fields.mjs';
import {lower as publish} from './journal.mjs';
import {machine} from './machine.mjs';
// A graph address identifies the required computation. A provider address
// identifies the exact executable sources admitted to realize that graph.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {ordered} from './ordered.mjs';
import {routing,sparse} from './numerics.mjs';

export function providerIdentity(kappa) {
  const construction=JSON.parse(execFileSync('python3',['-B','system/closure.py']));
  const files=[...construction,'tests/retirements.json','system/board.json','../src/boot.rs','Cargo.toml','Cargo.lock','checkpoint.json','checks/generated.json',
    ...readdirSync('src').map(f=>'src/'+f),
    ...readdirSync('system').filter(f=>/\.(mjs|patch|py|sh)$/.test(f)).map(f=>'system/'+f)];
  const entries=files.sort().map(path=>[path,kappa(readFileSync(path))]);
  return kappa(Buffer.from(JSON.stringify([...entries,...holds.hashes(kappa)])));
}

import {contractions,consumers,readiness} from './rows.mjs';

export function realize(board,arithmetic,graph,projection,identity,platform,kappa) {
  const x=graph.execution;
  assert.equal(x.provider,board.modelKappa,'wrong board');
  assert.equal(x.arithmetic,arithmetic.id,'wrong arithmetic');
  assert.equal(x.implementation,identity,'unauthorized implementation');
  assert.equal(x.capability,'decoder');
  for(const field of ['states','events','initial','cells'])
    assert.deepEqual(graph[field],board[field],'different settlement relation');
  const {relations,rank}=projection;
  assert.deepEqual(x.relations,relations,'changed decoder relations');
  const {fields,table,values,units}=representations(x.representations,board.execution.projection);
  const {active,observation,integer,scope,traversal,algebra,cohort,products,residency,ancestry,grant}=equivalence(x,units,kappa,board.execution.workloads);
  const {programs,domain}=scope;
  const {rows,kinds,joins,tags,layouts}=contractions(x.contractions,projection,units,integer.outputs);
  const uses=consumers(projection.plans),needs=readiness(x.readiness,projection.plans,relations);
  const files={
    ...cohort.files,...algebra.files,
    execution:execution.lower(x.equivalence.substitutions.execution.domain),
    holds:holds.lower(x.equivalence.substitutions.holds.domain),
    coordinates:coordinates.lower(x.equivalence.substitutions.coordinates.domain),
    rows,kinds,joins,fields,table,values,integer:integer.source,residues:active.source,
    ...activationPrograms(x.activations,projection,layouts,kappa),
    checkpoint:publish(x),
    indexed:folds(x.indexed,kappa),
    ops:evolution(x.evolution,kappa),heads:heads(x.evolution,arithmetic.execution),
    ...streams(x,arithmetic.execution,kappa),
    scalars:scalars(x.scalars,arithmetic.execution,kappa),
    ...machine(x.runtime,relations,programs,projection,platform,x.equivalence.substitutions.fold.domain,x.ordered,domain.traversal,x.equivalence.substitutions.successors.domain,x.equivalence.substitutions.walk.domain),
    ports:'#[allow(non_camel_case_types)]\n#[derive(Clone,Copy)]\n#[repr(usize)]\npub enum Port {\n'+
      relations.ports.map(name=>'    '+name+',').join('\n')+'\n}\n',
    // The released rank module is already embedded in a no_std crate.
    rank:rank.rust.replace(/^#!\[no_std\]\n/m,''),
    ...ordered(x.ordered,x.maps,arithmetic.execution),score:sparse(x.score),routes:routing(x.routing),
    resolution:products.source,residency:residency.source,ancestry:ancestry.source,workloads:scope.source
  };
  const sources={plans:projection.plans,body:files.machine,producer:readFileSync('src/decode.rs','utf8')};
  linkEvents(graph,x.equivalence.substitutions.frontier.domain.lifecycle);
  const observationProgram=frontierBinding(x,kappa,sources);
  files.grants=grant.source;
  files.frontier=physical(x,joins,observationProgram.code);
  files.winner=observationProgram.winner;
  recordBinding(x,kappa,sources);
  return {id:graph.modelKappa,plans:projection.plans,integer,units,uses,needs,tags,platform:platform.execution,relations,programs,scope:domain,sequence:x.runtime.sequence,regions:traversal.regions,files,grammar:x.grammar,language:projection.language};
}

export function writePrograms(dir,model) {
  for(const [name,text] of Object.entries(model.files))
    writeFileSync(dir+'/'+name+'.rs',text);
}

import {indexed} from './indexed.mjs';

// Export the numerical ABI. The signatures carry no operation bodies.
// Rust independently type-checks the calls at the SDK boundary.
export function folds(forms,kappa) {
  const entries=['normalize','gated','shared','inject'];
  assert.deepEqual(Object.keys(forms).sort(),entries.toSorted(),'incomplete indexed ABI');
  const definitions=new Map(), bindings=[];
  for(const name of entries) {
    const fold=indexed(forms[name],['f32','f64','i128','sigmoid','inverse_root'],kappa);
    assert.equal(fold.type,'()','expected exclusive output');
    definitions.set(fold.identity,fold.source);
    bindings.push('pub use self::'+fold.symbol+' as '+name+';');
  }
  return [...definitions.values(),...bindings].join('\n')+'\n';
}

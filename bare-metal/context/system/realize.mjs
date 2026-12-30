import {machine} from './machine.mjs';
// A graph address identifies the required computation. A provider address
// identifies the exact executable sources admitted to realize that graph.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {routing,sparse,maps} from './numerics.mjs';
import {decoderPrograms,emitDecoder} from './operators.mjs';

export function providerIdentity(kappa) {
  const files=['system/board.json','../src/boot.rs','virt.ld','Cargo.toml','Cargo.lock','checkpoint.json','checks/generated.json',
    ...readdirSync('src').map(f=>'src/'+f),
    ...readdirSync('system').filter(f=>/\.(mjs|patch|py|sh)$/.test(f)).map(f=>'system/'+f)];
  const entries=files.sort().map(path=>[path,kappa(readFileSync(path))]);
  return kappa(Buffer.from(JSON.stringify(entries)));
}

export function realize(board,arithmetic,graph,projection,identity,platform) {
  const x=graph.execution;
  assert.equal(x.provider,board.modelKappa,'wrong board');
  assert.equal(x.arithmetic,arithmetic.id,'wrong arithmetic');
  assert.equal(x.implementation,identity,'unauthorized implementation');
  assert.equal(x.capability,'decoder');
  for(const field of ['states','events','initial','cells'])
    assert.deepEqual(graph[field],board[field],'different settlement relation');
  const {relations,rank}=projection;
  assert.deepEqual(x.relations,relations,'changed decoder relations');
  const programs=decoderPrograms(board.execution.workloads,relations);
  const files={
    ...machine(x.runtime,relations,programs,projection,platform),
    ports:'#[allow(non_camel_case_types)]\n#[derive(Clone,Copy)]\n#[repr(usize)]\npub enum Port {\n'+
      relations.ports.map(name=>'    '+name+',').join('\n')+'\n}\n',
    // The released rank module is already embedded in a no_std crate.
    rank:rank.rust.replace(/^#!\[no_std\]\n/m,''),
    maps:maps(x.maps,arithmetic.execution),score:sparse(x.score),routes:routing(x.routing),
    workloads:emitDecoder(programs,relations.ports,relations)
  };
  return {id:graph.modelKappa,relations,programs,files,grammar:x.grammar,language:projection.language};
}

export function writePrograms(dir,model) {
  for(const [name,text] of Object.entries(model.files))
    writeFileSync(dir+'/'+name+'.rs',text);
}

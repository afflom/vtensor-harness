import {relationships} from './relations.mjs';
// Resolve the decoder's published packet equations with the harness's
// canonical identity implementation. The decoder is vendored without its
// own copy of the harness. Keep module resolution local to this build.
import {reductions} from './numerics.mjs';
import assert from 'node:assert/strict';
import {appendFileSync,readdirSync,mkdtempSync,readFileSync,cpSync,mkdirSync,copyFileSync,symlinkSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';

export async function resolveProjection(harness) {
  const root=resolve(harness), decoder=join(root,'decoder');
  const load=path=>import(pathToFileURL(path));
  const dir=mkdtempSync(join(tmpdir(),'prism-closure-'));
  try {
    const src=join(dir,'src/prism'), tools=join(dir,'tools');
    cpSync(join(decoder,'src/prism'),src,{recursive:true});
    const catalog=join(dir,'prism');
    mkdirSync(catalog);
    for(const name of readdirSync(join(root,'prism')))
      if(name!=='byte-domain.json')symlinkSync(join(root,'prism',name),join(catalog,name));
    copyFileSync(join(decoder,'prism/byte-domain.json'),join(catalog,'byte-domain.json'));
    // Only the temporary module exposes its compiler and lexical domain.
    appendFileSync(join(src,'lexicon.mjs'),'\nexport {executable};\n');
    appendFileSync(join(src,'segmentation.mjs'),'\nexport {contractions};\n');
    symlinkSync(join(root,'node_modules'),join(dir,'node_modules'));
    for(const name of ['intent.mjs','transform.mjs','residency.mjs'])
      symlinkSync(join(root,'src/prism',name),join(src,name));
    mkdirSync(tools);
    for(const name of ['derive-packing.mjs','derive-contractions.mjs','derive-rank.mjs'])
      copyFileSync(join(decoder,'tools',name),join(tools,name));
    const {dispatch,lowerPacket}=await load(join(tools,'derive-packing.mjs'));
    const {packetPlan}=await load(join(src,'activation-packets.mjs'));
    const {contracts,reductionIdentity}=await load(join(src,'contractions.mjs'));
    const {identity}=await load(join(root,'src/prism/intent.mjs'));
    const {bindLifecycle}=await load(join(root,'src/prism/execution.mjs'));
    const read=path=>JSON.parse(readFileSync(path,'utf8'));
    const model=name=>bindLifecycle(read(join(root,'prism',name+'.json'))).modelKappa;
    const {subject,consumers,groups}=packetPlan();
    const record=read(join(decoder,'prism/lowering.json'));
    assert.equal(subject,record.activation,'unreleased packet definition');
    assert.equal(reductionIdentity,record.reductionIdentity,'unreleased reduction');
    const declaration=readFileSync(join(decoder,'prism/products/encoded-graph.rs'),'utf8');
    // Verify the complete released dispatch before reading its wire arms.
    // A permutation of two real consumers must never authorize a new codec.
    const lowered=dispatch(declaration);
    assert.equal(identity(lowered),record.dispatch,'unreleased decoder dispatch');
    const arms=[...lowered.matchAll(/^\s*(\w+) => Self::(?:\w+\(\w+::)?(\w+)\)?,\s*$/gm)];
    const binding=Object.fromEntries(arms.map(([,key,method])=>[key,method]));
    assert.equal(arms.length,consumers.size);
    const tags=[...declaration.matchAll(/^const (\w+): i32 = (\d+);$/gm)].map(([,name,tag])=>[name,Number(tag)]);
    assert.equal(new Set(tags.map(([,n])=>n)).size,consumers.size);
    assert.equal(new Map(tags).size,tags.length);
    const programs=Object.fromEntries(Object.values(contracts).flatMap(c=>Object.entries(c.programs)));
    // Compile in the same scope as the released packet definitions. Keep
    // each equation keyed by its content address, never by traversal order.
    const packets=new Map([...groups].map(([id,g])=>[id,lowerPacket(g.equation)]));
    const reduced=reductions(programs);
    const d=await load(join(src,'decoders.mjs'));
    const plans={input:d.qwenTextInput().program,condition:d.tokenConditioning().program,
      recurrent:d.qwenRecurrentDecoder().program,attention:d.qwenAttentionDecoder(false).program,
      indexed:d.qwenAttentionDecoder(true).program,readout:d.qwenReadout().program,
      winner:d.greedySelection().program};
    const {lowerRank}=await load(join(tools,'derive-rank.mjs'));
    const rank=lowerRank();
    assert.equal(rank.rust,readFileSync(join(decoder,'prism/products/rank.rs'),'utf8'),'unreleased rank');
    const relations=relationships(plans,rank,identity);
    const lex=read(join(decoder,'prism/lexicon.json'));
    const {executable}=await load(join(src,'lexicon.mjs'));
    const {partition,contractions}=await load(join(src,'segmentation.mjs'));
    assert.equal(partition,lex.partition,'wrong token partition');
    relations.lexical={partition,binding:lex.binding,lexicon:identity(lex),
      executable:identity(readFileSync(join(decoder,'src/prism/lexicon.mjs'),'utf8'))};
    const language={lex,executable,contractions:[...contractions]};
    const roots=plans.condition.plan.map(p=>JSON.parse(p.meaning))
      .filter(m=>m.primitive==='signedRootGate');
    assert.equal(roots.length,1,'ambiguous conditioning law');
    assert.equal(roots[0].attrs.width,'h');
    return {binding,packets,programs,identity,reduced,relations,plans,rank,language,minimum:roots[0].attrs.minimum,domain:{
      provider:model('provider'),settlement:model('fulfillment'),
      activation:subject,reduction:reductionIdentity,
      consumers:Object.fromEntries([...consumers].map(([name,packet])=>
        [name,{packet,reduction:identity(programs[name])}])),
      wire:Object.fromEntries(tags)
    }};
  } finally { rmSync(dir,{recursive:true,force:true}); }
}

// Wire labels are confined to the decoder boundary. The emitted methods
// keep their own reduction even when they consume one activation class.
export function lowerProjection(plan, resolved) {
  const {domain,binding,sharing}=plan;
  assert.deepEqual(binding,resolved.binding,'unbound decoder method');
  assert.deepEqual(domain,resolved.domain,'unbound numerical dependencies');
  assert.deepEqual(sharing,{
    packet:'activation',coefficient:'verifiedBlock',accumulator:'orderedConsumer',
    correction:'equalAffineReductions',residency:'liveDemand',probe:false
  },'unsupported projection contract');
  const {consumers,wire}=domain;
  assert.deepEqual(Object.keys(binding).sort(),Object.keys(wire).sort());
  assert.deepEqual(Object.values(binding).sort(),Object.keys(consumers).sort());
  const groups=new Map();
  for(const [name,method] of Object.entries(binding)){
    assert.match(name,/^[A-Z][A-Z0-9_]*$/);
    assert.match(method,/^[A-Z][A-Za-z0-9]*$/);
    const {packet}=consumers[method];
    if(!groups.has(packet))groups.set(packet,[]);
    groups.get(packet).push(name);
  }
  const ordered=Object.entries(binding);
  const classes=[...groups.values()];
  const representatives={Plain:'Plain',Bfloat:'Bfloat',Symmetric:'Symmetric',AffineFour:'Grouped'};
  const owner=classes.map(keys=>{
    const names=keys.map(k=>binding[k]).filter(name=>Object.hasOwn(representatives,name));
    assert.equal(names.length,1,'unsupported activation class');
    return representatives[names[0]];
  });
  const correction=consumers.AffineFour;
  const affine=ordered.filter(([,name])=>consumers[name].packet===correction.packet &&
    consumers[name].reduction===correction.reduction).map(([wire])=>wire);
  assert.deepEqual(affine.map(key=>binding[key]).sort(),['AffineFive','AffineFour'].sort());
  return [
    '// Generated from '+domain.activation+' and '+domain.reduction,
    ...ordered.map(([k])=>'pub const '+k+':u32='+wire[k]+';'),
    '#[derive(Clone,Copy,Debug,Eq,PartialEq)] pub enum PacketClass {'+owner.join(',')+'}',
    'pub const fn packet(format:u32)->PacketClass { match format {',
    ...classes.map((keys,i)=>keys.join('|')+'=>PacketClass::'+owner[i]+','),
    '_=>panic!("unbound projection"), }}',
    'pub const fn affine(format:u32)->bool { matches!(format,'+affine.join('|')+') }',
    'pub const PACKET_CLASSES:usize='+classes.length+';',
    'pub const fn slot(format:u32)->usize {packet(format) as usize}',
    'pub const ACTIVATION:&str="'+domain.activation+'";',
    '#[allow(unused_parens,non_snake_case)] pub mod encode {',
    ...classes.map((keys,i)=>'#[inline(always)] pub fn '+owner[i].toLowerCase()+
      resolved.packets.get(consumers[binding[keys[0]]].packet)),
    '}',resolved.reduced,
    'pub const REDUCTION:&str="'+domain.reduction+'";',''
  ].join('\n');
}

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {residues} from '../system/residues.mjs';

export function checkResidues(law,compiled,kappa){
  const {units,files}=compiled;
  const lower=(x,u=units)=>residues(x,u,kappa);
  const {source,evidence}=lower(law);
  assert.equal(source,files.residues);
  for(const [tag,{plan}] of evidence){
    const {groups,width,count}=units.get(tag).residue;
    assert.deepEqual(plan.views,Array.from({length:groups},(_,group)=>({
      group,activation:group*width,gain:group*count/groups
    })));
  }
  const unique=new Set([...evidence.values()].map(({id})=>id));
  assert.equal(unique.size,(source.match(/fn residue_[0-9a-f]{64}</g)||[]).length);
  const alias=JSON.parse(JSON.stringify(law).replaceAll('"segment"','"section"')
    .replaceAll('"residue"','"output"'));
  assert.equal(lower(alias).source,source);
  const other=structuredClone(law);
  other.expression.value=['sum','tap',['sum','segment',['sum','group',
    ['mul',['read','weight','group','segment','tap','residue'],
      ['mul',['read','activation','consumer','group','segment','tap','residue'],
        ['read','gain','group','segment']]]]]];
  assert.equal(lower(other).source,source);
  const invalid=[
    x=>x.expression.free.reverse(),
    x=>x.expression.free.fill('residue'),
    x=>x.coordinates.reverse(),
    x=>x.coordinates[1]='group',
    x=>x.dimensions.tap='group count',
    x=>x.expression.value[2][2][1][2]='tap',
    x=>x.expression.value[2][2][1][3]='group',
    x=>x.expression.value[2][2][2][2][1][5]='other',
    x=>x.expression.value[2][2][2][2][2].pop(),
    x=>x.expression.value[2][2][2][2][1][1]='activation',
    x=>x.expression.value[2][2][2][2][0]='add',
    x=>x.expression.value[2][2][2][1]='residue',
    x=>x.ownership='mutable',
    x=>x.domain='binary32',
    x=>x.overflow='saturate',
    x=>x.realization.rounding='before join',
    x=>x.realization.subtotal='u16',
    x=>delete x.realization.coordinates,
    x=>x.realization.coordinates='specialize consumers',
    x=>x.realization.join='horizontal'
  ];
  for(const edit of invalid){
    const x=structuredClone(law);
    edit(x);
    assert.throws(()=>lower(x),String(edit));
  }
  const change=edit=>{
    const u=structuredClone(units);
    for(const entry of u.values())if(entry.basis==='affine')edit(entry);
    return lower(law,u);
  };
  for(const edit of [u=>delete u.residue,u=>u.residue.count++,u=>u.residue.width++,
      u=>u.residue.gain=2**15,u=>u.residue.weight=128,
      u=>{u.residue.weight=127;u.residue.gain=32767;}])
    assert.throws(()=>change(edit),String(edit));
  const spans=weight=>[...change(u=>u.residue.weight=weight).evidence.values()]
    .filter(x=>x.plan.segments===1).map(x=>x.plan.span);
  assert.ok(spans(63).every(v=>v===2)&&spans(64).every(v=>v===1));
  console.log('Checked residue incidence, physical bounds, gain alignment and shared arithmetic identities');
}

// Compile the same relation for smaller, odd-sized vectors and independent
// bound changes at the precise point where a packed addition becomes unsafe.
export function probes(law,kappa){
  return [63,64,127].map((weight,i)=>{
    const groups=3,width=12,lanes=groups*width;
    const units=new Map(['affine','signed'].map((basis,j)=>[j,{basis,lanes,
      residue:{groups,width,weight,gain:128,count:groups*(j+1)}}]));
    const {source}=residues(law,units,kappa);
    return ['mod probe'+i+' {','const LIMIT:i8='+weight+';',
      readFileSync('tests/residues.rs','utf8'),readFileSync('tests/residue_scalar.rs','utf8'),source,'}'].join('\n');
  }).join('\n');
}


// Execute the same emitted functions as the image with scalar physical
// instructions. The one-hot oracle is independent of the specialization.
export function addressed(execution,units,kappa){
  const {source,evidence}=residues(execution.residues,units,kappa);
  const calls=[];
  let shape;
  for(const tag of evidence.keys()){
    const {groups,width,count}=units.get(tag).residue;
    if(shape)assert.deepEqual(shape,[groups,width]);
    shape=[groups,width];
    calls.push('isolate::<'+tag+','+count/groups+'>();');
  }
  const [groups,width]=shape;
  function probe(name,program,expectation){
    return ['mod '+name+' {','const SUMS:usize='+groups+';const GROUP_SIZE:usize='+width+';',
      readFileSync('tests/residue_scalar.rs','utf8'),readFileSync('tests/residue_address.rs','utf8'),
      program,'#[test] '+expectation+' fn every_address(){',...calls,'}}'].join('\n');
  }
  // Keep bounds and instruction counts intact. These substitutions alter
  // only a physical coordinate or a dependency on an independent consumer.
  const altered=[
    ['activation','&inputs[c][0..]','&inputs[c][1..]'],
    ['multiplier','gains.as_flattened()[0]','gains.as_flattened()[1]'],
    ['coefficient','w[0]','w[1]'],
    ['consumer','&inputs[c]','&inputs[0]']
  ];
  return [probe('addressed',source,''),...altered.map(([name,from,to])=>{
    const changed=source.replace(from,to);
    assert.notEqual(changed,source);
    return probe('changed_'+name,changed,'#[should_panic(expected = "coordinate")]');
  })].join('\n');
}

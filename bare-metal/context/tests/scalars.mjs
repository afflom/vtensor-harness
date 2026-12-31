// Recover the operand numbers from the *declared* SSA edges and compare
// every operation, binary64 coefficient and result to the separate SDK.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {scalars} from '../system/scalars.mjs';

function readReference(count){
  const pins=JSON.parse(readFileSync('checks/generated.json'));
  for(const key of ['reference_log_instruction.rs','reference_log_coefficient.rs']){
    assert.equal(createHash('sha256').update(readFileSync('../inputs/'+key)).digest('hex'),pins[key]);
  }
  const tmp=mkdtempSync(join(tmpdir(),'prism-wide-'));
  try{
    const exe=join(tmp,'read');
    execFileSync('rustc',['--edition=2021','tests/logarithm.rs','-o',exe]);
    return execFileSync(exe,[String(count)],{encoding:'utf8'}).trim().split('\n');
  }finally{
    rmSync(tmp,{recursive:true});
  }
}

const expanded=f=>f.body[0][3][1][1];
function program(f){
  const rows=expanded(f);
  const row=(i,name,args)=>{
    const [keys,op,...terms]=rows[i];
    assert.equal(op,name);
    assert.deepEqual(terms,args);
    return keys;
  };
  const [parameter]=f.ports[0];
  assert.deepEqual(f.body[0].slice(0,3),['case','reference_log_prepare',[parameter]]);
  const [normalized]=row(0,'flag',[false]);
  const [offset]=row(1,'reference_log_offset',[parameter,normalized]);
  const [reduced,segment]=row(2,'reference_log_segment',[offset]);
  const [magnitude,power]=row(3,'reference_log_power',[offset]);
  const [inverse,center]=row(4,'reference_log_center',[segment]);
  const slots=[...row(5,'decode',[reduced]),magnitude,...row(6,'expand',[power]),
    ...row(7,'expand',[inverse]),...row(8,'expand',[center])];
  const ops=new Map([['add64',0],['promote',1],['round',2],['convert',5],['mul64',14]]);
  const constants=[],instructions=[];
  for(const [[out],op,x,y] of rows.slice(9,-2)){
    if(op==='binary64'){
      assert.equal(instructions.length,0);
      constants.push(x);
    }else{
      assert.ok(ops.has(op)&&slots.includes(x)&&(y===undefined||slots.includes(y)));
      instructions.push([ops.get(op),slots.indexOf(x),y===undefined?0:slots.indexOf(y)].join(' '));
    }
    slots.push(out);
  }
  const output=row(rows.length-2,'encode',[slots.at(-1)]);
  assert.deepEqual(rows.at(-1),['yield',...output]);
  return {constants,instructions};
}

export function checkScalars(spec,laws,kappa){
  const emit=x=>scalars(x,laws,kappa);
  const source=emit(spec);
  const wide=program(spec.functions.logPositive);
  const ref=readReference(wide.constants.length);
  assert.deepEqual([...wide.constants,...wide.instructions],ref);
  assert.ok(!/reference_log_(instruction|coefficient)|\bloop\b|\bwhile\b/.test(source));
  const mutate=fn=>{const s=structuredClone(spec);fn(s.functions,s.scan);return s};
  const invalid=[
    f=>delete f.logPositive,
    f=>f.logPositive.body.push(['refuse']),
    f=>f.logPositive.body[0][3].pop(),
    f=>expanded(f.logPositive)[1][1]='unresolved',
    f=>expanded(f.logPositive)[1][2]='answer',
    f=>expanded(f.logPositive)[3][2]='segment',
    f=>expanded(f.logPositive)[4][2]='offset',
    f=>expanded(f.logPositive).find(r=>r[1]==='binary64')[2]='-1',
    f=>expanded(f.logPositive).find(r=>r[1]==='mul64')[1]='mul32',
    f=>expanded(f.logPositive).find(r=>r[1]==='mul64')[3]='magnitude',
    f=>expanded(f.logPositive).find(r=>r[1]==='round')[1]='promote',
    f=>f.smooth.body[1][2][0]=-1,
    f=>f.smooth.body[1][3][0][1]=[['refuse']],
    f=>f.smooth.body[1][3][2][1]=f.smooth.body[1][3][0][1],
    f=>f.rotation.body[1][3][0][1][0][2]='mantissa',
    f=>f.rotation.body[1][3][0][1].push(['refuse']),
    f=>f.rotation.body[1][3][1][1][0][2].reverse(),
    f=>f.ratio.body[0][1]='apply.ratio',
    f=>f.transform.body[1][1]='law.decay',
    f=>f.transform.body[0][1]='law.unknown',
    f=>f.transform.body[1][0]=['real'],
    f=>f.transform.result.pop(),
    f=>f.transform.implementation='callback',
    f=>f.extra=f.seed,
    (_,s)=>s.seed='unbound',
    (_,s)=>s.update=s.observe,
    (_,s)=>s.order='descending',
    (_,s)=>s.partition='overlap',
    (_,s)=>s.ownership='shared'
  ];
  for(const change of invalid)assert.throws(()=>emit(mutate(change)),String(change));
  const renamed=mutate((f,scan)=>{
    f.seed.ports[0][0]='z';
    f.seed.body[0][2]='z';
    f.recurrence=f.advance;
    delete f.advance;
    scan.advance='recurrence';
  });
  assert.equal(emit(renamed),source);
  // A well-typed, different computation still needs independent evidence.
  let altered=0;
  for(const [i,row] of expanded(spec.functions.logPositive).entries()){
    if(!['add64','mul64','binary64'].includes(row[1]))continue;
    const changed=mutate(f=>{
      const r=expanded(f.logPositive)[i];
      if(r[1]==='binary64')r[2]=(BigInt('0x'+r[2])^1n).toString(16).padStart(16,'0');
      else r[1]=r[1]==='mul64'?'add64':'mul64';
    });
    assert.notEqual(emit(changed),source);
    const {constants,instructions}=program(changed.functions.logPositive);
    assert.notDeepEqual([...constants,...instructions],ref);
    altered++;
  }
  alternateScan(scalars,kappa);
  console.log('Verified',wide.instructions.length,'log instructions and',wide.constants.length,
    'coefficients. Rejected',invalid.length,'invalid forms and distinguished',altered,'numerical substitutions');
}

// Change the scan's state law, plane count and observation cardinality.
// Three disjoint components are permuted, with the displaced component
// scaled by the current state. Both unary observations share a definition.
function alternateScan(compiler,kappa) {
  const product={
    ports:[['a','f32'],['b','f32']],result:['f32'],body:[
      [['x'],'promote','a'],[['y'],'promote','b'],[['p'],'mul64','x','y'],
      [['z'],'round','p'],['yield','z']
    ]
  };
  const model={
    functions:{
      smooth:{ports:[['x','f32']],result:['f32'],body:[['yield','x']]},
      read:{ports:[['signal','f32']],result:['f32'],body:[['yield','signal']]},
      begin:{ports:[['i','index']],result:['f32'],body:[
        [['x'],'coordinate','i'],['yield','x']
      ]},
      scale:{ports:[['a','f32'],['n','index']],result:['f32'],body:[
        [['x'],'coordinate','n'],[['y'],'apply.product','a','x'],['yield','y']
      ]},
      product,
      cycle:{ports:['a','b','c','gain'].map(x=>[x,'f32']),result:['f32','f32','f32'],body:[
        [['z'],'apply.product','a','gain'],['yield','b','c','z']
      ]}
    },
    scan:{seed:'begin',invariant:'scale',advance:'product',observe:'read',update:'cycle',
      order:'ascending',partition:'equalContiguous',ownership:'exclusive'}
  };
  const source=compiler(model,{},kappa);
  const ids=[...source.matchAll(/pub use self::(\w+) as (?:smooth|observe);/g)].map(m=>m[1]);
  assert.equal(ids.length,2);
  assert.equal(ids[0],ids[1]);
  const tmp=mkdtempSync(join(tmpdir(),'prism-scan-'));
  try{
    const exe=join(tmp,'scan');
    const input=source+readFileSync('tests/planes.rs','utf8');
    execFileSync('rustc',['--edition=2021','-','-o',exe],{input});
    execFileSync(exe);
  }finally{
    rmSync(tmp,{recursive:true});
  }
  console.log('Matched three-plane permutation, independent widths, prior reads and immutable suffixes');
}

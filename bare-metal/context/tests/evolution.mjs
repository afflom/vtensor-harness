import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {evolution,heads,validateHeads} from '../system/evolution.mjs';

export function checkEvolution(x,arithmetic,kappa,files){
  const model=x.evolution;
  function compile(edit){
    const copy=structuredClone(model);
    edit(copy);
    return {ops:evolution(copy,kappa),heads:heads(copy,arithmetic)};
  }
  const live=compile(()=>{});
  assert.equal(files.ops,live.ops);
  assert.equal(files.heads,live.heads);
  // Declarations, axes and read sets, never names, establish identity.
  const alias=JSON.parse(JSON.stringify(model,(_,v)=>v==='faded'?'variable':v));
  assert.equal(evolution(alias,kappa),live.ops);
  const variants=[
    [v=>v.basis.sdk='unverified',/unauthorized/],
    [v=>v.basis.contract='fastProduct',/unauthorized/],
    [v=>v.scalar='binary64',/binary32/],
    [v=>v.rounding='relaxed',/nearestEven/],
    [v=>v.initial='read',/positiveZero/],
    [v=>v.settle='partial',/allRows/],
    [v=>v.ownership='alias',/exclusiveRows/],
    [v=>v.ports[2][1]='column',/row ABI/],
    [v=>v.nodes[0][1]='provider',/unsupported evolution/],
    [v=>v.nodes[0].push('query'),/arity/],
    [v=>v.nodes[0][2]='after',/unresolved evolution/],
    [v=>v.nodes[2][3]='value',/contraction domain/],
    [v=>v.nodes[1][2]='faded',/unresolved evolution/],
    [v=>v.nodes[3][0]='value',/ambiguous evolution/],
    [v=>v.nodes.push(['extra','mul','gain','gain']),/undemanded/],
    [v=>v.successor='residual',/non-injective/],
    [v=>v.observe='after',/invalid observation/],
    [v=>v.observe='missing',/unresolved evolution/],
    [v=>v.retain.row='difference',/incomplete restoration cut/],
    [v=>v.retain.gate='log',/nonnegative/],
    [v=>v.retain.key='query',/wrong retained/],
    [v=>v.nodes[6][2]='prior',/incomplete restoration cut/],
    [v=>v.nodes[7][2]='prior',/observation bypasses commit/],
    [v=>v.nodes[2][3]='query',/incomplete state/],
    [v=>v.head.index[0]='bitMask',/group pull/],
    [v=>v.head.views.fill('key'),/invalid recurrent views/],
    [v=>v.head.controls.push('alpha'),/invalid controls/],
    [v=>v.head.decay[0]='unknown',/unsupported head operation/],
    [v=>v.head.gain[1]='future',/unresolved head/],
    [v=>v.head.gain[1]='alpha',/dead control/]
  ];
  for(const [edit,reason] of variants)assert.throws(()=>compile(edit),reason,String(edit));
  const roles=x.relations.inputs;
  const stage={};
  for(const [name,shape] of Object.entries({channels:[7,42],gates:[7,8],bias:[4,1],decay:[4,1],
      recurrenceKernel:[2,30],stateNorm:[3,1],stateOutput:[12,7]})){
    stage[roles[name]]=[...shape,1];
  }
  // Immutable gate matrix rows and the packed projection follow the
  // input dimension, even with an unequal number of heads and groups.
  const geometry={recurrence:{heads:4,groups:3,d:3,inner:12,kernel:2},hidden:7,stages:[stage]};
  validateHeads(model,roles,geometry);
  for(const name of Object.keys(stage)){
    const bad=structuredClone(geometry);
    bad.stages[0][name][0]++;
    assert.throws(()=>validateHeads(model,roles,bad),/incompatible recurrent operand/);
  }
  // Reverse the signed update. Live, genesis and retained paths must
  // change together. A stale separately defined restore would disagree.
  const other=compile(v=>{
    v.nodes[6][1]='sub';
    v.head.views.reverse();
    v.head.controls.reverse();
  });
  assert.notEqual(other.ops,live.ops);
  assert.notEqual(other.heads,live.heads);
  const tmp=mkdtempSync(join(tmpdir(),'prism-evolution-'));
  try{
    const folder=join(tmp,'system');
    mkdirSync(folder);mkdirSync(join(tmp,'products'));
    copyFileSync('.local/products/exponential.rs',join(tmp,'products/exponential.rs'));
    for(const [name,source] of Object.entries({...other,indexed:files.indexed}))
      writeFileSync(join(folder,name+'.rs'),source);
    const file=join(folder,'test.rs'),exe=join(tmp,'test');
    writeFileSync(file,readFileSync('tests/relation-change.rs'));
    execFileSync('rustc',['--edition=2021','-O',file,'-o',exe]);
    execFileSync(exe);
  }finally{
    rmSync(tmp,{recursive:true});
  }
  console.log('Verified alternate successor, capture and restore. Rejected',variants.length,
    'invalid graphs and',Object.keys(stage).length,'physical substitutions');
}

// Compile each subset of the admitted borrowed instructions. All have to
// preserve the same visible history, even with a non-associative update.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {traversal} from '../system/traversal.mjs';

const {facets}=JSON.parse(readFileSync('system/decoder.json')).admission.prismModel;
const spec=facets.desiredState.execution.contractions;
const subsets=[{}];
for(const [op,pattern] of Object.entries(spec.flow.implementations)) {
  subsets.push(...subsets.map(s=>({...s,[op]:pattern})));
}
const source=subsets.map((implementations,i)=>{
  const flow={...spec.flow,implementations};
  return [
    'mod provider'+i+' { use super::*;',
    traversal({...spec,flow}),
    'include!("../../tests/row-delivery.rs");',
    '#[test] fn trace(){',
    'let borrowed=['+['direct','paired'].map(k=>Object.hasOwn(implementations,k))+'];',
    'include!("../../tests/traversal.rs");',
    '}}'
  ].join('\n');
});
// Substitute only the physical types and geometry. Reuse the admitted
// equations with a scalar provider that reports every coefficient read.
import {integers} from '../system/integer.mjs';
import {runtimeCompiler} from '../system/contract.mjs';
import {resolve} from 'node:path';
const {kappa}=await runtimeCompiler(resolve(process.env.HARNESS||'../..'));
import {addressed,probes} from './residues.mjs';
import {representations} from '../system/fields.mjs';
const provider=JSON.parse(readFileSync('system/console.json')).admission.prismModel;
const {execution}=facets.desiredState;
const {units}=representations(execution.representations,provider.facets.desiredState.execution.projection);
source.push(addressed(execution,units,kappa));
source.push(probes(facets.desiredState.execution.residues,kappa));
const domains=[
  {basis:'pair',lanes:5,integer:{groups:1}},
  ...['parityGrid','signedGrid'].map(basis=>({basis,lanes:15,integer:{groups:3,gain:7}}))
];
source.push(['mod independent {',readFileSync('tests/integer.rs','utf8'),
  integers(facets.desiredState.execution.integer,domains,kappa).source,'}'].join('\n'));
const file='target/proof/traversal';
writeFileSync(file+'.rs',readFileSync('tests/observation.rs','utf8')+'\n'+source.join('\n'));
execFileSync('rustc',['--edition=2021','--test',file+'.rs','-o',file],{stdio:'inherit'});
execFileSync(file,[],{stdio:'inherit'});

// The guest counts all distinct consumers, including cache hits. Every
// physical stream has at least one consumer. Each spilled stream spends
// at least (firstSpill - 1) of the excess. Report a lower bound without
// inferring a route distribution or equating scratch with total memory.
const probe=file+'-extent';
writeFileSync(probe+'.rs',[
    '#![allow(dead_code,unused_imports)]',
    readFileSync('tests/observation.rs','utf8'),traversal(spec),
    // Each finite instruction can serve one width. Among n+1 widths
    // at least one must have a dynamic state domain.
    'fn main(){let mut xs=Vec::new(); for _ in 0..='+Object.keys(spec.flow.implementations).length+
    '{xs.push(&[] as &[u16]);',
    'if RowPlan::bind(&xs,0).workspace()!=0 {println!("{}",xs.len());break;}}}'
  ].join('\n'));
execFileSync('rustc',['--edition=2021',probe+'.rs','-o',probe],{stdio:'inherit'});
const firstSpill=Number(execFileSync(probe,[],{stdio:['ignore','pipe','inherit']}));
if(!Number.isSafeInteger(firstSpill)||firstSpill<1)throw Error('unresolved accumulator allocation');
const {decoder}=JSON.parse(readFileSync('checks/provider.json'));
const matches=readdirSync('checks').map(name=>'checks/'+name).filter(path=>
  existsSync(path+'/result.json')&&JSON.parse(readFileSync(path+'/result.json')).decoder===decoder);
if(matches.length!==1)throw Error('expected a unique traversal trial');
const [head]=matches;
for(const trial of ['candidate','stream/candidate']) {
  const trace=readFileSync(head+'/'+trial+'.log','utf8');
  if(!trace.includes('DECODER '+decoder+'\n'))
    throw Error('wrong trial admission');
  const parts=[...trace.matchAll(/^CONTRACTIONS demands (\d+) distinct (\d+) streams (\d+) /gm)];
  if(parts.length!==1)throw Error('expected a single trajectory');
  const [demand,distinct,streams]=parts[0].slice(1).map(Number);
  if(!(demand>=distinct&&distinct>=streams&&streams>0))throw Error('inconsistent demand');
  const spill=firstSpill===1?streams:Math.floor((distinct-streams)/(firstSpill-1));
  console.log(trial,'streams needing no heap accumulator, at least',Math.max(streams-spill,0),'of',streams);
}

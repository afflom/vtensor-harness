// A verified tile price is available at publication. Reading it needs no
// numerical dispatch. Refinement uses only observed, private, useful work.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {demand} from '../../prism/obligations/demand.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {admitted} from '../prices/demand.mjs';
import {lower as publication} from '../prices/lower.mjs';

export function contract(plan){
  const law=policy=>identity({authority:plan.key,policy});
  const {key,manifest}=demand({
    axes:['geometry','program','worker'],
    sources:[
      ['published','verified-ms','immutable',['geometry','program']],
      ['visits','count','state',['geometry','program','worker']],
      ['mean','sustained-ms','state',['geometry','program','worker']]
    ],
    instructions:{
      observed:{inputs:['count','sustained-ms','verified-ms'],output:'ms',law:law('nonempty mean or acquired observation')},
      least:{inputs:['ms'],output:'program',law:law('ordered argmin'),reduce:true}
    },
    nodes:{price:['observed','visits','mean','published'],choice:['least',['program'],'price']},
    observations:[['choice','program',['geometry','worker']]]
  });
  const [offer,decision]=manifest.steps;
  assert.deepEqual(offer.axes,[0,1,2]);
  assert.deepEqual(decision.bound,[1]);
  assert.deepEqual(decision.axes,[0,2]);
  assert.deepEqual(manifest.release[decision.step],[offer.step]);
  return {key,manifest};
}
export function lower(input=admitted()){
  const {code:body,proof:prior}=publication(input);
  const {plan}=prior;
  const demand=contract(plan);
  const [offer,decision]=demand.manifest.steps;
  const state=['shared.price','local.visits','local.mean'];
  assert.deepEqual(demand.manifest.ports.map(p=>p.mode),['immutable','state','state']);
  assert.deepEqual(decision.args,[{step:offer.step}]);
  const price=i=>{
    const [visits,mean,sample]=offer.args.map(({slot})=>state[slot]+'['+i+']');
    return '('+visits+' ? '+mean+' : '+sample+')';
  };
  let code=body;
  function edit(pattern,emit){
    assert.equal([...code.matchAll(pattern)].length,1,'Unbound quote relation');
    code=code.replace(pattern,emit);
  }
  edit(/        \/\/ Acquisition cost[^]*?(?=        apply\(programs\[best\],out\);)/g,()=>[
    '        size_t best=0;',
    '        for (size_t i=1;i<programs.size();i++)',
    '            if ('+price('i')+' < '+price('best')+') best=i;',
    ''
  ].join('\n'));
  const {programs}=plan;
  const starts=programs.map(x=>x+'Starts');
  const micros=programs.map(x=>x+'AdmissionUs');
  const names=[...prior.names,...starts,...micros];
  edit(/, metric_count \};/g,()=>', '+[...starts,...micros].map(k=>'metric_'+k).join(', ')+', metric_count };');
  // Attribute construction expense once. The worker clock recording the
  // entire admission contains these intervals, so never add them to it.
  edit(/    prism_counts\[metric_admissionMicros\]/g,marker=>programs.map((_,i)=>
    '    prism_counts[metric_'+micros[i]+'].fetch_add(uint64_t(shared.price['+i+']*1000.0+0.5),std::memory_order_relaxed);'
  ).join('\n')+'\n'+marker);
  edit(/        local\.mean\[best\]\+=/g,marker=>
    '        if (!local.visits[best]) prism_counts[metric_'+starts[0]+'+best].fetch_add(1,std::memory_order_relaxed);\n'+marker);
  return {code,proof:{plan,demand,names,source:prior.source,admission:prior.target,target:identity(code)}};
}
export function bind(text){
  const input=admitted();
  assert.equal(text.split(input).length,2,'Unrecognized browser tile program');
  const {code,proof}=lower(input);
  return {source:text.replace(input,()=>code),proof};
}
if(import.meta.main){
  const [input,output]=process.argv.slice(2);
  const {source,proof}=bind(readFileSync(input,'utf8'));
  writeFileSync(output,source,{flag:'wx'});
  console.log(JSON.stringify(proof,null,2));
}

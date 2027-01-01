import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {scheduleFold} from '../system/fold.mjs';
import {liftFold} from './fold-flow.mjs';

const x=JSON.parse(readFileSync('system/decoder.json')).admission.prismModel.facets.desiredState.execution;
const model=x.runtime.mixture;
const {domain}=x.equivalence.substitutions.fold;
function verify(graph,rule,law) {
  const {source}=scheduleFold(graph,rule,law);
  const steps=new Set(['platform']);
  liftFold(source,graph,rule,law,(name,_,deps)=>{
    assert.ok(!steps.has(name)&&deps.every(key=>steps.has(key)));
    steps.add(name);
    return name;
  });
  const reversed=structuredClone(graph);
  reversed.nodes.reverse();
  assert.equal(scheduleFold(reversed,rule,law).source,source);
  const names=new Map(Object.keys(graph.inputs).sort().map((name,i)=>[name,'argument'+i]));
  for(const [outputs] of graph.nodes)for(const output of outputs)names.set(output,'port'+names.size);
  const renamed={inputs:Object.fromEntries(Object.entries(graph.inputs).map(([k,v])=>[names.get(k),v])),
    nodes:graph.nodes.map(([out,op,...args])=>[out.map(k=>names.get(k)),op,...args.map(k=>names.get(k))]),
    observations:Object.fromEntries(Object.entries(graph.observations).map(([k,v])=>[k,names.get(v)]))};
  assert.equal(scheduleFold(renamed,rule,law).source,source);
  return source;
}
const original=verify(model,domain,x.ordered);
assert.equal(original,readFileSync('.local/system/mixture.rs','utf8'));

// A sensor signal uses coordinates and gains in the reverse result order.
// Settlement takes its factor before a trailing bias and its values last.
const order={partition:['channel'],axis:'instant',address:['channel','instant'],
  transition:'difference',ownership:'moveFirst',settlement:'afterLast',
  delivery:'ascending',available:['max','producer','predecessor']};
const contract={observation:'sample',inputs:['signal'],output:'reading',borrow:[],
  reduction:{value:'points',coordinate:'indices',factor:'weights',carry:'running',
    domain:order.address,transition:order.transition},
  ports:{split:{args:['signal'],returns:['weights','indices','offset']},
    calibrate:{args:['indices'],returns:['points']},
    finish:{args:['weights','offset','points'],returns:['reading']}}};
const sample={inputs:{input:'signal'},nodes:[
  [['answer'],'finish','g','b','y'],
  [['g','i','b'],'split','input'],
  [['y'],'calibrate','i']],observations:{sample:'answer'}};
const source=verify(sample,contract,order);
let refused=0;
function deny(graph,rule,law,edit,expected=assert.AssertionError){
  const args=structuredClone([graph,rule,law]);
  edit(...args);
  assert.throws(()=>scheduleFold(...args),expected);
  refused++;
}
for(const edit of [
  (g,r)=>r.borrow.push(r.reduction.factor),
  (g,r)=>r.borrow.push(r.reduction.value),
  (g,r)=>r.borrow.push(r.reduction.coordinate),
  (g,r)=>r.reduction.carry=r.output,
  (g,r)=>r.reduction.value=r.reduction.factor,
  (g,r)=>r.reduction.domain=['unbound'],
  (g,r)=>r.reduction.transition='foreign',
  (g,r)=>r.ports.unknown={args:[],returns:['vacant']},
  (g,r,l)=>l.delivery='unordered',
  (g,r,l)=>l.available=['max','producer','producer'],
  (g,r,l)=>l.settlement='beforeFirst',
  (g,r,l)=>l.ownership='copy',
  (g,r,l)=>l.axis='other',
])for(const args of [[model,domain,x.ordered],[sample,contract,order]])deny(...args,edit);

for(const args of [[model,domain,x.ordered],[sample,contract,order]]){
  deny(...args,g=>g.nodes.pop(),{message:'unbound dependency'});
  deny(...args,g=>g.nodes[0][2]='undeclared',{message:'unbound dependency'});
}

// Two independent streams have identical types. Exchanging their gains
// preserves arity, type, ownership and input counts, but breaks provenance.
const twin=structuredClone(contract);
twin.ports.pair={args:['reading','reading'],returns:['pair']};
twin.inputs.push('signal');
twin.output='pair';
const paired={inputs:{a:'signal',b:'signal'},nodes:[
  [['ga','ia','ba'],'split','a'],[['gb','ib','bb'],'split','b'],
  [['ya'],'calibrate','ia'],[['yb'],'calibrate','ib'],
  [['ra'],'finish','ga','ba','ya'],[['rb'],'finish','gb','bb','yb'],
  [['result'],'pair','ra','rb']],observations:{sample:'result'}};
const coupled=verify(paired,twin,order);
deny(paired,twin,order,g=>{g.nodes[4][2]='gb';g.nodes[5][2]='ga'});
let rewired=0;
for(const [text,graph,rule,law] of [
  [source,sample,contract,order],[original,model,domain,x.ordered],[coupled,paired,twin,order]
]){
  // Substitute every previously defined value at each physical use.
  // This includes pairs with equal signatures from distinct invocations.
  const ready=new Set();
  const lines=text.split('\n');
  for(const [index,line] of lines.entries()){
    const statement=line.match(/^let (.+?) = (.*);$/);
    const rhs=statement?statement[2]:line;
    for(const hit of rhs.matchAll(/_v[0-9]+/g)){
      for(const slot of ready){
        if(slot===hit[0])continue;
        const pos=line.length-rhs.length-(statement?1:0)+hit.index;
        const edit=line.slice(0,pos)+slot+line.slice(pos+hit[0].length);
        const changed=lines.toSpliced(index,1,edit).join('\n');
        assert.throws(()=>liftFold(changed,graph,rule,law,()=>''),assert.AssertionError);
        rewired++;
      }
    }
    if(statement)for(const id of statement[1].match(/_v[0-9]+/g)){
      assert.ok(!ready.has(id));
      ready.add(id);
    }
  }
  for(const [index,row] of text.split('\n').entries())if(row.startsWith('let ')){
    const changed=text.split('\n').toSpliced(index,1).join('\n');
    assert.throws(()=>liftFold(changed,graph,rule,law,()=>''));refused++;
  }
}
const folder=mkdtempSync(join(tmpdir(),'ordered-fold-'));
try{
  const input=join(folder,'sample.rs'),exe=join(folder,'sample');
  writeFileSync(input,source+readFileSync('tests/fold.rs','utf8'));
  execFileSync('rustc',['--edition=2021','-C','overflow-checks=yes',input,'-o',exe],{stdio:'inherit'});
  execFileSync(exe,[],{stdio:'inherit'});
}finally{rmSync(folder,{recursive:true,force:true})}
console.log('Verified independent fold interfaces, rejected',refused,'invalid grants and projections and',rewired,'physical rewires');

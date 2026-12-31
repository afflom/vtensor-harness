// Compile a recurrent row relationship. A stored cut is a substitution
// environment for the SAME successor graph. Neither the replay path nor
// the empty predecessor has a separately authored update equation.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {indexed} from './indexed.mjs';

const fields=(o,names)=>assert.deepEqual(Object.keys(o).sort(),names.split(' ').sort(),'unknown evolution field');
const binary=new Map([['add','+'],['sub','-'],['mul','*']]);
const roles=['matrix','column','row','gate','scalar','column','dimension'];
const masks={matrix:3,column:1,row:2,gate:1,scalar:0,dimension:0};
const arity=new Map([['exact',2],['exponential',1],['inverseRoot',1],...[...binary.keys()].map(k=>[k,2])]);

function graph(def,kappa){
  fields(def,'scalar rounding ownership initial settle head ports nodes successor observe retain basis');
  assert.equal(def.scalar,'binary32');
  assert.equal(def.rounding,'nearestEven');
  assert.equal(def.ownership,'exclusiveRows');
  assert.equal(def.initial,'positiveZero');
  assert.equal(def.settle,'allRows');
  fields(def.head,'index controls decay gain views');
  fields(def.retain,'key gate row');
  const names=new Map(),nodes=new Map();
  function register(name,op,inputs,mask){
    assert.ok(typeof name==='string'&&name.length&&!names.has(name),'ambiguous evolution binding');
    const address=kappa(Buffer.from(JSON.stringify([def.scalar,def.rounding,def.basis,op,inputs.map(x=>x.address),mask])));
    assert.match(address,/^blake3:[0-9a-f]{64}$/);
    if(!nodes.has(address))nodes.set(address,{op,inputs,address,mask});
    names.set(name,nodes.get(address));
    return names.get(name);
  }
  function lookup(key){
    assert.ok(names.has(key),'unresolved evolution dependency '+key);
    return names.get(key);
  }
  assert.deepEqual(def.ports.map(p=>p[1]),roles,'incompatible row ABI');
  const ports=def.ports.map((pair,i)=>{
    assert.equal(pair.length,2);
    return register(pair[0],'input'+i,[],masks[pair[1]]);
  });
  const [prior,key,value,log,gain,query,width]=ports;
  for(const line of def.nodes){
    const [name,op,...args]=line;
    assert.ok(arity.has(op)&&args.length===arity.get(op),'unsupported evolution operation or arity');
    const inputs=args.map(lookup),[a,b]=inputs;
    let mask=inputs.reduce((n,p)=>n|p.mask,0);
    if(op==='exact'){
      assert.ok(a.mask===3&&b.mask===1,'invalid contraction domain');
      mask=2;
    }
    register(name,op,inputs,mask);
  }
  const successor=lookup(def.successor),observe=lookup(def.observe);
  const gate=lookup(def.retain.gate),row=lookup(def.retain.row);
  assert.equal(lookup(def.retain.key),key,'wrong retained operand');
  assert.equal(gate.op,'exponential','missing nonnegative evidence');
  assert.deepEqual(gate.inputs,[log],'unavailable factor input');
  assert.equal(row.mask,2,'invalid retained row');
  assert.equal(successor.mask,3,'non-injective successor');
  assert.equal(observe.mask,2,'invalid observation');
  function closure(roots,cut=[]){
    const seen=new Set(roots);
    for(const x of seen)if(!cut.includes(x))for(const p of x.inputs)seen.add(p);
    return seen;
  }
  const live=closure([successor]);
  assert.ok(!live.has(query)&&[prior,key,value,log,gain,row].every(v=>live.has(v)),'incomplete state dependencies');
  const projection=closure([observe],[successor]);
  assert.ok(projection.has(successor)&&projection.has(query),'observation bypasses commit');
  assert.ok(!projection.has(prior),'stale predecessor in observation');
  assert.equal(closure([successor,observe]).size,nodes.size,'undemanded evolution node');
  const record=[prior,key,gate,row];
  const restore=closure([successor],record);
  assert.ok(record.every(x=>restore.has(x))&&[...restore].every(x=>record.includes(x)||binary.has(x.op)),
    'incomplete restoration cut');
  return {ports,prior,key,value,log,gain,query,width,successor,observe,gate,row,record};
}

// Lower a path between two reduction barriers. A lane expression remains
// virtual until a contraction or settlement demands a row. The previous
// contents may be overwritten only after the last read of that version.
function program(g,origin){
  const {prior,key,query,value,gain,width,gate,successor,row,observe}=g;
  const pre=[],body=[],terminal=[],optional=[],fields=[];
  let target=body,serial=0;
  const temp=()=>'t'+serial++;
  const scalar=code=>({code});
  const column=(code,owner)=>({code,owner,lane:true});
  const zero={...column('0.0_f32'),zero:true};
  let readsGate=false;
  const bindings=new Map([
    [key,column('d.key[i]')],[query,column('q[i]')],
    [value,scalar('d.value[j]')],[gain,scalar('d.gain')],[width,scalar('n as f32')],
    [gate,column('factors[if _uniform{0}else{i}]')],
    [prior,origin?zero:column('cells[i]',prior)]
  ]);
  let resident=origin?null:prior;
  function valid(v){
    assert.ok(!v.owner||resident===v.owner,'read after row retirement');
    return v;
  }
  function materialize(node,commit){
    const v=valid(term(node));
    if(v.zero&&!commit)return v;
    if(node===resident)return v;
    assert.ok(v.lane,'expected a row');
    target.push('for i in 0..n{cells[i]='+v.code+';}');
    const result=column('cells[i]',node);
    resident=node;
    bindings.set(node,result);
    return result;
  }
  function term(node){
    if(node===gate)readsGate=true;
    if(bindings.has(node))return valid(bindings.get(node));
    const {op,inputs,mask}=node;
    const [a,b]=inputs;
    let result;
    if(op==='exact'){
      assert.ok(b===key||b===query,'contraction requires an immutable row');
      const array=materialize(a,false);
      // The sum of exact zero products with finite input rounds to +0.
      // A skipped contraction still owes the finite input check.
      if(array.zero){
        assert.equal(b,key,'unvalidated zero operand');
        result=scalar('0.0_f32');
      }else result=scalar('contract(cells,'+(b===key?'d.key':'q')+')?');
    }else if(op==='inverseRoot'){
      const v=term(a);
      assert.ok(!v.lane,'invalid root argument');
      result=scalar('inverse_root('+v.code+')?');
    }else{
      assert.ok(binary.has(op),'unsupported row instruction');
      const x=term(a),y=term(b);
      valid(x);valid(y);
      const code='('+x.code+binary.get(op)+y.code+')';
      // Positive zero times a finite nonnegative exponential stays +0.
      // No addition is removed, including the final addition to +0.
      if(op==='mul'&&((x.zero&&b===gate)||(y.zero&&a===gate)))result=zero;
      else result=(mask&1)?column(code,x.owner||y.owner):scalar(code);
    }
    if(!result.lane){
      const id=temp();
      const projected=mask===0&&target===terminal;
      if(projected)fields.push(id);
      (mask===0?(projected?optional:pre):target).push('let '+id+':f32='+result.code+';');
      result=scalar(id);
    }
    bindings.set(node,result);
    return result;
  }
  const saved=term(row);
  body.push('if let Some(out)=&mut corrections{out[j]='+saved.code+';}');
  materialize(successor,true);
  target=terminal;
  const projection=term(observe);
  assert.equal(resident,successor,'observation modified the committed row');
  terminal.push('if !'+projection.code+'.is_finite(){return None;}out[j]='+projection.code+';');
  // Invariants used only at readout have no demand on a state-only step.
  if(optional.length){
    const tuple='('+fields.join(',')+',)';
    pre.push('let observe=if projection.is_some(){',...optional,'Some('+tuple+')}else{None};');
    terminal.unshift('let '+tuple+'=observe?;');
  }
  return {pre,body,terminal,readsGate};
}

// Substitute the retained frontier and hand the remaining pointwise
// expression to the general indexed compiler. Only the shape of the
// gate differs between a broadcast and a per-column representation.
function restoration(g,uniform,kappa){
  const leaves=new Map(g.record.map((node,i)=>[node,'p'+i]));
  function substitute(node){
    if(leaves.has(node))return leaves.get(node);
    return [node.op,...node.inputs.map(substitute)];
  }
  const ports=[['p0','f32','update',['r','c']],['p1','f32','read',['c']],
    ['p2','f32',uniform?'value':'read',uniform?[]:['c']],['p3','f32','read',['r']]];
  return indexed({ports,axes:[['r',['p3']],['c',['p1']]],outer:['r'],write:['c'],reduce:[],
    state:[],nonempty:['r','c'],result:substitute(g.successor)},['f32'],kappa);
}

// The SDK prefix exports the admitted arithmetic primitives. The only
// declaration imported after that boundary is the borrowed input record.
// The released provider's complete transition remains an independent oracle.
function primitives(basis){
  const path='products/ops.rs';
  const pin=JSON.parse(readFileSync('checks/generated.json'))[path];
  assert.deepEqual(basis,{contract:'exactBinaryProductSum',exponential:'verdant',
    root:'roundedRootReciprocal',sdk:pin},'unauthorized arithmetic basis');
  const source=readFileSync(resolve(process.env.HARNESS||'../..','prism',path),'utf8');
  assert.equal(createHash('sha256').update(source).digest('hex'),pin,'arithmetic source drift');
  const prefix=source.slice(0,source.indexOf('/// Read twice'));
  const [record]=source.match(/pub struct Delta<'a> \{[^{}]+\}/g)||[];
  assert.ok(record&&prefix.endsWith('}\n')&&prefix.includes('fn inverse_root('));
  assert.doesNotMatch(prefix,/fn (rms|hyper|delta)\(/);
  return prefix.replace('include!("exponential.rs");','include!("../products/exponential.rs");')+
    'include!("indexed.rs");\n'+record+'\n';
}

function entry(g,origin){
  const name=origin?'initial_delta':'capture_delta';
  const {pre,body,terminal,readsGate}=program(g,origin);
  const basis=new Map([['exponential','exponential']]);
  const factor=basis.get(g.gate.op);
  assert.ok(factor,'unresolved factor');
  return [
    '#[allow(unused_parens)] pub fn '+name+'(d:Delta,state:&mut [f32],scratch:&mut [f32],',
    'mut projection:Option<(&[f32],&mut [f32])>,mut corrections:Option<&mut [f32]>)->Option<()>{',
    'let n=d.key.len();let gates=d.log_decay.len();',
    'if n==0||state.len()!=n.checked_mul(n)?||d.value.len()!=n||!d.gain.is_finite()',
    '||(gates!=1&&gates!=n)||corrections.as_ref().is_some_and(|x|x.len()!=n)',
    '||projection.as_ref().is_some_and(|(q,out)|q.len()!=n||out.len()!=n){return None;}',
    ...(origin?['if !d.key.iter().all(|x|x.is_finite()){return None;}']:[]),
    'let factors=scratch.get_mut(..gates)?;',
    'for (out,&x) in factors.iter_mut().zip(d.log_decay){',
    '*out='+factor+'(x)?;if !out.is_finite(){return None;}}',
    ...(readsGate?['let _uniform=gates==1;']:[]),
    ...pre,
    'for (j,cells) in state.chunks_exact_mut(n).enumerate(){',...body,
    'if let Some((q,out))=&mut projection{',...terminal,
    '}else if !cells.iter().all(|x|x.is_finite()){return None;}}',
    'Some(())}'
  ];
}

export function evolution(def,kappa){
  const g=graph(def,kappa);
  const singleton=restoration(g,true,kappa),lanes=restoration(g,false,kappa);
  const source=[
    primitives(def.basis),
    ...entry(g,true),...entry(g,false),
    'pub fn delta(d:Delta,state:&mut [f32],scratch:&mut [f32],projection:Option<(&[f32],&mut [f32])>)->Option<()>{',
    'capture_delta(d,state,scratch,projection,None)}',
    singleton.source,lanes.source,
    'pub fn apply(state:&mut [f32],key:&[f32],factors:&[f32],rows:&[f32])->Option<()>{',
    'let n=key.len();if rows.len()!=n||!key.iter().chain(rows).all(|v|v.is_finite())',
    '||!factors.iter().all(|v|v.is_finite()&&*v>=0.){return None;}',
    'if let [factor]=factors{'+singleton.symbol+'(state,key,*factor,rows)}',
    'else{'+lanes.symbol+'(state,key,factors,rows)}}'
  ].join('\n')+'\n';
  return source;
}

// The head projection is shared by computation and restoration. Only
// positional bindings reach the target. Gate fields are consecutive
// blocks of the declared head extent, independent of the layer count.
export function heads(def,arithmetic){
  const {index,controls,gain,decay,views}=def.head;
  assert.deepEqual(views.toSorted(),['key','query'],'invalid recurrent views');
  assert.deepEqual(index,['remainder','ordinal','groups'],'unsupported group pull');
  assert.ok(controls.length&&new Set(controls).size===controls.length,'invalid controls');
  const wires=new Map([['bias','bias[i]'],['scale','scale[i]']]);
  for(const [j,key] of controls.entries()){
    assert.ok(typeof key==='string'&&key.length&&!wires.has(key),'ambiguous gate field');
    wires.set(key,'gates['+j+'*N+i]');
  }
  const used=new Set();
  function lower(expr){
    if(typeof expr==='string'){
      assert.ok(wires.has(expr),'unresolved head dependency');
      used.add(expr);
      return wires.get(expr);
    }
    const [op,...args]=expr;
    assert.match(op,/^[a-z][a-z0-9_]*$/);
    assert.ok(Object.hasOwn(arithmetic.functions,op)&&
      arithmetic.functions[op].ports.length===args.length&&
      !Object.hasOwn(arithmetic.wide,op)&&!arithmetic.wideResults.includes(op),'unsupported head operation');
    return 'law::'+op+'('+args.map(lower).join(',')+')';
  }
  const outputs=[decay,gain].map(lower);
  assert.equal(used.size,wires.size,'dead control input');
  const select=name=>'&source['+views.indexOf(name)+'*band..][..band]';
  const op=new Map([['remainder','%']]);
  return [
    'fn control<const N:usize>(gates:&[f32],bias:&[f32],scale:&[f32])->[(f32,f32);N]{',
    'assert_eq!((gates.len(),bias.len(),scale.len()),(N.checked_mul('+controls.length+').unwrap(),N,N));',
    'core::array::from_fn(|i|('+outputs.join(',')+'))}',
    'fn grouped(source:&[f32],i:usize,groups:usize,width:usize)->&[f32]{',
    'assert!(groups>0&&width>0&&source.len()==groups.checked_mul(width).unwrap());',
    '&source[(i'+op.get(index[0])+'groups)*width..][..width]}',
    'fn bands(source:&[f32],band:usize)->(&[f32],&[f32]){',
    'assert_eq!(source.len(),band.checked_mul('+views.length+').unwrap());',
    '('+select('query')+','+select('key')+')}'
  ].join('\n')+'\n';
}

export function validateHeads(def,inputs,geometry){
  if(!geometry.recurrence)return;
  const {heads:n,groups:g,d,inner,kernel}=geometry.recurrence;
  const count=n*def.head.controls.length;
  const channels=g*d*def.head.views.length+inner;
  for(const m of [n,g,d,inner,kernel,count,channels+inner,inner*d]){
    assert.ok(Number.isSafeInteger(m)&&m>0,'invalid recurrence geometry');
  }
  assert.equal(n*d,inner,'unbound head partition');
  const shapes={channels:[geometry.hidden,channels+inner],gates:[geometry.hidden,count],
    bias:[n,1],decay:[n,1],recurrenceKernel:[kernel,channels],stateNorm:[d,1],
    stateOutput:[inner,geometry.hidden]};
  const layers=geometry.stages.filter(stage=>Object.hasOwn(stage,inputs.channels));
  assert.ok(layers.length,'missing recurrent stage');
  for(const stage of layers)for(const [role,shape] of Object.entries(shapes)){
    assert.deepEqual(stage[inputs[role]]?.slice(0,3),[...shape,1],'incompatible recurrent operand '+role);
  }
}

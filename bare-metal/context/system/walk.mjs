// ABI of ordered products on the borrowed sequence provider. These
// signatures bind scalar projections, state slots and already-linked calls.
// The ABI does not choose an iteration domain, branch, carry or commit.
import assert from 'node:assert/strict';
import {chain} from './chain.mjs';
import {validateTraversal} from './scope.mjs';

const projections={
  stages:['','catalog','literal','STAGES'],
  states:['sequence','states','field','states'],
  history:['sequence','tokens','field','history'],
  stageCount:['catalog','extent','method','len'],
  stateCount:['states','extent','method','len'],
  rowCount:['rows','extent','method','len'],
  length:['tokens','extent','method','len'],
  empty:['','extent','literal','0'],
  unit:['','extent','literal','1'],
  difference:['extent extent','extent','binary','-'],
  suffixOffset:['extent extent','extent','member','checked_sub'],
  interval:['extent extent','interval','binary','..'],
  nonempty:['extent','flag','nonzero'],
  cardinality:['flag','extent','call','usize::from'],
  aligned:['catalog exclusive','index state','zip','(&(@,_,_),@)'],
  pending:['tokens extent','extent token','span','(@,&@)'],
  exclusive:['states','exclusive','borrow','&mut '],
  tokens:['tokens','tokenView','borrow','&'],
  borrowed:['rows','rowView','borrow','&'],
  rotations:['phases','phaseView','borrow','&'],
  reborrow:['frontier','lease','borrow','&mut *'],
  coordinate:['index','coordinate','call','Some'],
  pair:['lease coordinate','host','call',''],
  next:['index extent','extent','binary','+'],
  stage:['phaseView rows state tokenView extent','frame','record','StageFrame',
    ['phases','hidden','state','history','outputs']],
  hasScan:['catalog','flag','exists','2',false],
  basis:['','basis','literal','ATTENTION_THETA'],
  domain:['basis interval','phases','call','Phase::domain'],
  none:['','phases','literal','Vec::new()'],
  contains:['tokens tokenView','flag','method','starts_with'],
  require:['flag','effect','predicate'],
  origin:['','prefix','literal','paths::ROOT'],
  lookup:['paths prefix token','entry','expect','get','unbound predecessor'],
  step:['entry','step','field','state'],
  address:['entry','prefix','field','id'],
  database:['frontier','database','field','db'],
  position:['database','cursor','field','position'],
  seek:['cursor extent','effect','assign','='],
  replay:['step frontier exclusive extent extent','effect','method','apply'],
  publish:['tokens token','effect','method','push'],
  number:['layer','coordinate','field','1'],
  index:['coordinate','index','method','unwrap'],
  at:['catalog index','descriptor','at'],
  conditional:['descriptor','flag','field','1'],
  recurrent:['descriptor','flag','field','2'],
  rows:['frame','rows','field','hidden'],
  context:['frame','tokens','field','history'],
  cell:['frame','state','field','state'],
  requested:['frame','extent','field','outputs'],
  phasesOf:['frame','phaseView','field','phases'],
  ports:['','ports','literal','ATTENTION_PORTS'],
  project:['layer rows ports','rows rows','method','mix'],
  delta:['layer rowView state extent','rows','method','recurrent'],
  scan:['layer rowView state extent extent phaseView','rows','method','attention'],
  frontier:['layer','frontier','field','0'],
  receipt:['database','receipt','field','receipt'],
  omitted:['receipt','counter','field','omitted'],
  count:['counter extent','effect','assign','+=']
};

const interfaces={
  Sequence:{
    traverse:[{self:'sequence',f:'frontier',hidden:'rows',predict:'flag'},'unit',
      "(&mut self,f:&mut Frontier<'_>,hidden:&mut [V],predict:bool)"],
    restore_path:[{self:'sequence',f:'frontier',paths:'paths',input:'tokens',anchor:'prefix',tip:'prefix'},'extent',
      "(&mut self, f:&mut Frontier<'_>, paths:&paths::Paths<Step>,\n        input:&[usize],anchor:paths::Prefix,tip:paths::Prefix)->usize"]
  },
  "Layer<'_, '_>":{
    prepare_attention:[{self:'layer',frame:'frame'},'frame rows rows',
      "<'a>(&mut self,frame:StageFrame<'a>)->(StageFrame<'a>,Vec<V>,Vec<V>)"],
    advance_state:[{self:'layer',frame:'frame',x:'rows'},'frame rows',
      "<'a>(&mut self,frame:StageFrame<'a>,x:Vec<V>)->(StageFrame<'a>,Vec<V>)"]
  }
};

// Only owned numerical rows have a passive destructor in this ABI.
// A handle, loan or causal frame cannot be retired by a tuple pattern.
export function passiveRows(operation){
  const layer=interfaces["Layer<'_, '_>"];
  if(!Object.hasOwn(layer,operation))return [];
  const [,result,signature]=layer[operation];
  const physical=signature.split('->(').at(-1).slice(0,-1).split(',');
  const types=result.split(' ');
  assert.equal(physical.length,types.length);
  return types.flatMap((type,i)=>type==='rows'&&physical[i]==='Vec<V>'?[i]:[]);
}

// Infer the support of the same ordered suffix consumed by execution.
// Require the complete preimage of every downstream state update. No
// concrete width is sampled to prove equality of two symbolic extents.
export function demand(sequence,rows){
  const {intermediate,terminal}=sequence;
  const result={};
  for(const [key,observation] of Object.entries(terminal)){
    function support(term,last){
      assert.ok(Array.isArray(term));
      const [op,...args]=term;
      if(op==='select'){
        assert.equal(args.length,3);
        assert.equal(args[0],'last');
        const a=support(args[1],last),b=support(args[2],last);
        return last?a:b;
      }
      if(op==='cardinality'){
        assert.deepEqual(args,['predict']);
        return key==='observe'?'final':'empty';
      }
      assert.deepEqual(term,['rowCount','hidden']);
      return 'all';
    }
    assert.equal(support(rows,false),'all','missing causal preimage');
    assert.equal(support(rows,true),key==='observe'?'final':'empty','incorrect terminal projection');
    result[key]={intermediate,terminal:observation};
  }
  return result;
}

export function walk(sequence,definitions,programs,traversal,domain){
  assert.deepEqual(Object.keys(domain).sort(),['axes','graphs','path','publish','rows']);
  assert.deepEqual(domain.axes,sequence.traversal);
  assert.deepEqual(domain.axes,['position','stage']);
  assert.deepEqual(domain.path,sequence.path);
  assert.deepEqual(domain.path,['parent','token']);
  assert.equal(domain.publish,sequence.publish);
  assert.equal(domain.publish,'afterSuccess');
  const {source,prelude,steps,observation,choice,terminal}=sequence;
  const used=[source,prelude,...Object.keys(steps),observation,choice];
  assert.ok(used.every(name=>/^[a-z][a-z_0-9]*$/.test(name)));
  assert.deepEqual(used.sort(),Object.keys(definitions).sort());
  validateTraversal(programs,sequence,traversal);
  const regions=demand(sequence,domain.rows);
  const abi={...projections,condition:['layer rows tokens state','effect','method',prelude]};
  for(const [mode,name] of Object.entries(terminal)){
    assert.match(name,/^[a-z][a-z_0-9]*$/);
    abi[mode]=['host frame','effect','macro',name,programs.get(name).root!=='unit'];
  }
  const graphs=structuredClone(domain.graphs),trace=[];
  assert.deepEqual(Object.keys(graphs).sort(),Object.values(interfaces).flatMap(g=>Object.keys(g)).sort());
  let references=0;
  function specialize(node){
    if(Array.isArray(node)){
      if(node.length===1&&node[0]==='support'){
        references++;
        return domain.rows;
      }
      return node.map(specialize);
    }
    if(node&&typeof node==='object')return Object.fromEntries(Object.entries(node).map(([k,v])=>[k,specialize(v)]));
    return node;
  }
  const bodies=[];
  for(const [owner,methods] of Object.entries(interfaces)){
    bodies.push('impl '+owner+' {');
    for(const [name,[params,result,signature]] of Object.entries(methods)){
      const graph=specialize(graphs[name]);
      const proof=chain(graph,params,result,abi,'        ');
      trace.push([name,proof.trace]);
      bodies.push('    fn '+name+signature+'{',proof.source,'    }');
    }
    bodies.push('}');
  }
  assert.equal(references,1,'unbound traversal support');
  return {source:bodies.join('\n'),trace,regions};
}

// The physical index is also the index of the state borrow. A truncated
// zip or a reordered table cannot be authorized by a correct port union.
export function stageTable(stages,geometry){
  assert.ok(stages.length&&stages.length===geometry.stages.length,'incomplete indexed domain');
  assert.equal(stages.some(row=>!row.recurrent),Boolean(geometry.scan),'unbound phase domain');
  assert.equal(stages.some(row=>row.recurrent),Boolean(geometry.recurrence),'unbound state domain');
  const entries=stages.map(({layer,conditional,recurrent,ports,...other},i)=>{
    assert.deepEqual(other,{});
    assert.equal(layer,i,'noncausal stage coordinate');
    assert.equal(typeof conditional,'boolean');
    assert.equal(typeof recurrent,'boolean');
    assert.deepEqual(ports,Object.keys(geometry.stages[i]).sort(),'unpriced stage input');
    return '('+[layer,conditional,recurrent].join(',')+')';
  });
  return 'pub const STAGES:&[(usize,bool,bool)]=&['+entries.join(',')+'];';
}

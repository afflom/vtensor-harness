// Specialize Desktop's proof graph over free evidence variables. A conclusion
// has one checked producer, or is itself an input. Only conjunction is
// commutative. The application retains every ordered operand and its context.
import {identity,missing} from '../../src/prism/intent.mjs';
import {support} from './support.mjs';

function check(test){if(!test)throw Error('invalid proof binding')}
const plans=new Map(), type='proposition';
function conjunction(arity){
  if(plans.has(arity))return plans.get(arity);
  const inputs={},expressions={},operators={both:{args:[type,type],result:type,pure:true}};
  let level=Array.from({length:arity},(_,i)=>{inputs['p'+i]=type;return 'p'+i});
  let i=0;
  while(level.length>1){
    const next=[];
    for(let j=0;j<level.length;j+=2){
      if(j+1===level.length){next.push(level[j]);continue}
      const key='r'+i++;
      expressions[key]=['both',level[j],level[j+1]];
      next.push(key);
    }
    level=next;
  }
  const plan=support({inputs,operators,expressions,roots:level});
  plans.set(arity,plan);
  return plan;
}

// Each input is already bound by the independent domain checker. Never
// import evidence or closures from the caller's previous plan.
export function proofProgram(definitions){
  const rows=definitions.map(({claim,law,deps})=>({claim,law,deps:deps?.slice()??deps,seed:null}));
  const ids=rows.map(({claim})=>identity(['judgment',claim]));
  check(new Set(ids).size===ids.length);
  const n=rows.length, users=[], pending=[], queue=[], gates=[], pairs=new Map();
  const shapes=new Map();
  let steps=0;
  function connect(port,args){
    pending[port]=args.length;
    for(const p of args)(users[p]??=[]).push(port);
    if(!args.length)queue.push(port);
  }
  function join(args){
    if(args.length<=1)return args;
    const {key,manifest}=conjunction(args.length);
    shapes.set(args.length,key);
    const ports=args.slice();
    for(const {operation,inputs:[a,b],results:[out]} of manifest.steps){
      check(operation==='both'&&ports[a]!=null&&ports[b]!=null);
      const pair=[ports[a],ports[b]], id=pair.join(',');
      steps++;
      if(!pairs.has(id)){
        const gate=n+gates.length;
        pairs.set(id,gate);
        gates.push(pair);
        connect(gate,pair);
      }
      ports[out]=pairs.get(id);
    }
    const result=ports[manifest.outputs[0]];
    check(manifest.outputs.length===1&&result!=null);
    return [result];
  }
  const roots=[];
  for(const [i,{claim,deps,law}] of rows.entries()){
    check(typeof claim==='string'&&claim);
    check(deps===null?law===null:
      typeof law==='string'&&law&&Array.isArray(deps)&&
      deps.every(p=>Number.isSafeInteger(p)&&p>=0&&p<n));
    roots[i]=join([...new Set(deps??[])].sort((a,b)=>a-b));
    connect(i,roots[i]);
  }
  // Evaluate once symbolically. A missing leaf is a singleton variable,
  // an unconditional result has empty support and cycles have no proof.
  const supportOf=[], order=[], terms=Array(n).fill(null);
  for(const i of queue){
    if(i>=n){
      const [a,b]=gates[i-n];
      supportOf[i]=new Set([...supportOf[a],...supportOf[b]]);
    }else{
      const {deps}=rows[i];
      supportOf[i]=roots[i].length?supportOf[roots[i][0]]:
        new Set(deps===null?[i]:[]);
      order.push(i);
    }
    for(const user of users[i]??[])if(--pending[user]===0)queue.push(user);
  }
  // Index the exact free variables of each finite application. A replacement
  // or withdrawal changes only proof terms whose transitive inputs changed.
  const leaves=new Map(),uses=new Map(),index=new Map(ids.map((id,i)=>[id,i]));
  for(const i of order){
    if(rows[i].deps===null)leaves.set(rows[i].claim,i);
    for(const p of supportOf[i]){
      if(!uses.has(p))uses.set(p,[]);
      uses.get(p).push(i);
    }
  }
  return function specialize(evidence){
    check(evidence instanceof Map);
    for(const [key,value] of evidence)
      check(leaves.has(key)&&typeof value==='string'&&value);
    const changed=new Set();
    for(const [key,i] of leaves){
      const seed=evidence.get(key)??null;
      if(rows[i].seed===seed)continue;
      rows[i].seed=seed;
      for(const user of uses.get(i))changed.add(user);
    }
    const supports=[],slots=new Map(),references=Array(n).fill(null),established=[];
    let evaluated=0;
    for(const i of order){
      if(!terms[i]||changed.has(i)){
        const {deps,law,seed}=rows[i];
        terms[i]=identity(deps===null?[seed===null?'variable':'given',ids[i],seed]:
          ['apply',ids[i],law,deps.map(p=>terms[p])]);
        evaluated++;
      }
      const values=[...supportOf[i]].filter(p=>rows[p].seed===null).sort((a,b)=>a-b);
      if(!values.length)established.push(ids[i]);
      const key=values.join(',');
      if(!slots.has(key))slots.set(key,supports.push(values)-1);
      references[i]=slots.get(key);
    }
    const residual=missing(ids,order.map(i=>ids[i]),established);
    const plan={order:order.slice(),supports,references,terms:terms.slice(),
      residual:residual.map(id=>index.get(id)),shapes:[...shapes],steps,gates:gates.length,
      program:identity([rows,terms])};
    return {plan,evaluated};
  };
}

export function resolveProofs(rows){
  const evidence=new Map(rows.filter(r=>r.seed!==null).map(r=>[r.claim,r.seed]));
  return proofProgram(rows)(evidence).plan;
}

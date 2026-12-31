// Recover the emitted decision rows as data, without evaluating generated
// text or importing the delivery emitter. Check for zero-width commits over
// the full reachable product of state, prefix existence and saved mark.
import assert from 'node:assert/strict';
import {compilePartition,quotient} from '../system/residuals.mjs';
import {verifyQuotient} from './partition-proof.mjs';

function extract(source,name){
  const lines=source.split('\n').filter(row=>row.startsWith('static '+name+':')||row.startsWith('const '+name+':'));
  assert.equal(lines.length,1,'ambiguous emitted '+name);
  const match=lines[0].match(/=(&?\[.*\]|\d+);$/);
  assert(match,'missing table initializer');
  return match[1].replace(/^&/,'');
}
export function recover(source){
  const initial=Number(extract(source,'INITIAL'));
  const intervals=JSON.parse(extract(source,'CLASSES').replaceAll('(','[').replaceAll(')',']'));
  const terminal=JSON.parse(extract(source,'FINAL'));
  const transitions=extract(source,'STEPS').replace(/\((true|false),(true|false),(None|Some\((\d+)\))\)/g,
    (_,before,after,destination,id)=>{
      assert(!(before==='true'&&after==='true'),'conflicting marks');
      return JSON.stringify([before==='true'?'prior':after==='true'?'end':null,destination==='None'?null:Number(id)]);
    });
  const rows=JSON.parse(transitions);
  assert.equal(rows.length,terminal.length);
  const table=rows.map((row,i)=>({row,finish:terminal[i]}));
  return {initial,intervals,table};
}

export function positive(machine){
  const reachable=new Set([JSON.stringify([machine.initial,false,false])]);
  for(const key of reachable){
    const [id,nonempty,saved]=JSON.parse(key);
    const {row,finish}=machine.table[id];
    assert(!nonempty||finish||saved,'zero-width exhaustion');
    for(const [action,next] of row){
      const valid=action==='end'||(action==='prior'?nonempty:saved);
      if(next===null)assert(valid,'zero-width commitment');
      else reachable.add(JSON.stringify([next,true,valid]));
    }
  }
  return reachable.size;
}

export function ingressFlow(bind,hash,kappa,decoder,language,source,receipt,vocabulary,physical){
  const {lexical}=decoder.execution.runtime;
  const {delivery}=lexical;
  const raw=compilePartition(lexical,language.contractions,language.domain);
  const proof=quotient(raw);
  const machine=recover(source);
  assert.deepEqual(machine,proof.machine);
  verifyQuotient(raw,{...proof,machine});
  assert.equal(language.identity(machine),delivery.quotient);
  assert.equal(vocabulary.machine,delivery.quotient);
  const artifact=receipt.artifacts['.local/system/partition.rs'];
  assert.equal(kappa(Buffer.from(source)),artifact);
  assert.equal(delivery.bindings['.local/system/partition.rs'][1],artifact);
  assert.deepEqual(receipt.witness.ingress,{quotient:delivery.quotient,
    domain:hash(delivery.domain),bindings:delivery.bindings});
  for(const [name,[,address]] of Object.entries(delivery.bindings))
    assert.equal(receipt.witness.grant?.bindings[name]?.[0]??receipt.artifacts[name],address);
  const input=bind('ingress.authority',{model:decoder.modelKappa,artifact,
    lexical:decoder.execution.relations.lexical,bindings:delivery.bindings},['platform']);
  const columns=bind('ingress.alphabet',{intervals:machine.intervals,initial:machine.initial},[input]);
  const decisions=machine.table.map((state,i)=>bind('ingress.state.'+i,state,[columns]));
  const verified=bind('ingress.quotient',{quotient:delivery.quotient,reachable:positive(machine)},decisions);
  const graph=bind('ingress.domain',{domain:hash(delivery.domain)},[input,verified]);
  const owners=dependencies(delivery.domain,source,bind,graph);
  const observed=bind('ingress.observed',{vocabulary},owners);
  return bind('ingress.settled',{physical:kappa(physical)},[observed]);
}

// Project the scoped predecessor relation through all owned subregions.
// A branch edge is a static obligation, never a claim that both arms ran.
// Independently compare the multiset of lowered inter-region calls.
export function dependencies(domain,source,bind,graph){
  const bodies=new Map(),done=new Map();
  const declarations=[...source.matchAll(/^(?:pub(?:\(crate\))? )?fn (\w+)\(/gm)];
  for(const [i,{1:name,index}] of declarations.entries()){
    if(!Object.hasOwn(domain,name))continue;
    assert(!bodies.has(name),'duplicate emission');
    bodies.set(name,source.slice(index,declarations[i+1]?.index).split('{').slice(1).join('{'));
  }
  assert.equal(bodies.size,Object.keys(domain).length,'incomplete emission');
  function owner(name){
    if(done.has(name)){
      assert(done.get(name),'cyclic operation');
      return done.get(name);
    }
    done.set(name,null);
    const calls=[];
    function walk(region,path,base){
      const ids=new Map();
      function resolve(id){
        assert(Object.hasOwn(region.nodes,id),'unknown predecessor');
        if(ids.has(id)){
          assert(ids.get(id),'cyclic ingress dependency');
          return ids.get(id);
        }
        ids.set(id,null);
        const node=region.nodes[id],key=path+'.'+id;
        const parents=new Set([node.prior===null?base:resolve(node.prior)]);
        const nested=[];
        function term(value){
          if(Array.isArray(value)){
            const [op,...args]=value;
            // The scalar source is the typed input adapter.
            const target=op==='source'?'scalar':op;
            if(bodies.has(target)){
              calls.push(target);
              parents.add(owner(target));
            }
            args.forEach(term);
          }
        }
        for(const [field,value] of Object.entries(node)){
          if(value?.nodes)nested.push([field,value]);
          else if(!['outputs','bind'].includes(field))term(value);
        }
        const start=bind(key,node,[...parents]);
        const children=nested.map(([field,child])=>walk(child,key+'.'+field,start));
        const end=children.length?bind(key+'.closed',{children},children):start;
        ids.set(id,end);
        return end;
      }
      const end=resolve(region.root);
      assert.equal(ids.size,Object.keys(region.nodes).length,'unreachable ingress step');
      return end;
    }
    const result=walk(domain[name],'ingress.'+name,graph);
    const observed=[...bodies.get(name).matchAll(/\b(\w+)\(/g)].map(m=>m[1]).filter(fn=>bodies.has(fn));
    assert.deepEqual(observed.sort(),calls.sort(),'unbound delivery calls in '+name);
    done.set(name,result);
    return result;
  }
  return Object.keys(domain).map(owner);
}

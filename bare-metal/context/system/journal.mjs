// Lower each repeated field family to a checked sum over its cardinality
// and to the same ordered writes. Only the ABI names below identify storage
// roles. Their domains, ordering and occurrence counts come from admission.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {codec,roles} from './continuity.mjs';
export const unit='.local/system/checkpoint.rs';
export const files=['src/context.rs','src/image.rs','src/session.rs'];

export function demand(x){
  const {continuation:wire,equivalence}=x;
  const effects=Object.values(equivalence.substitutions.successors.domain.effects);
  const targets=Object.fromEntries(effects.map(({operation,state,realization:r})=>
    [r.target,{state,operation,kind:r.kind}]));
  assert.equal(Object.keys(targets).length,effects.length);
  const select=kind=>{
    const names=Object.keys(targets).filter(k=>targets[k].kind===kind);
    assert.equal(names.length,1);
    return names[0];
  };
  const ordered=select('orderedPair'),index=select('indexUpdate');
  const input={contract:'contract',producer:'producer',history:'history',pending:'pending'};
  const observed={memory:select('rankUpdate'),partial:index,history:'history',conditioning:'ple',tail:'pool.tail'};
  for(const key of ['history','ple'])assert.equal(targets[key].kind,'window');
  const once=(record,ports)=>({record,fields:wire.records[record].map(([role,type])=>{
    assert(Object.hasOwn(ports,role));return [ports[role],type];
  })});
  return {
    domain:wire.domain,targets,
    regions:{
      state:[once('layer',observed),
        {record:'count',from:'tiles'},{record:'address',each:'tiles'},
        {record:'count',from:ordered},{record:'address',each:'complete'},
        {record:'lane',each:'tail'}],
      checkpoint:[once('authority',input),once('sequence',input),{record:'reference',each:'states'}]
    },
    order:['index',ordered,'state','checkpoint'],
    charge:'sum of aligned extents',visibility:'after root',ownership:'borrow'
  };
}

// Independent scopes bind these storage roles. A producer defines both
// the size program and the byte program, including ragged inner sequences.
function region(name,steps,records,wireTypes){
  const countOf={tiles:'s.pool.tiles.len()',kv:'s.kv.count'};
  const root={contract:'&resident::contract()',producer:'&resident::producer()',
    history:'&seq.history',pending:'&chat.pending'};
  const each={
    tiles:['s.pool.tiles.len()','&s.pool.tiles','tile','address','&sealed.get(tile.address)'],
    complete:['full','s.kv.stored[..full].iter()','a','address','&sealed.get(*a)'],
    tail:['lanes','tail','x','lane','x'],
    states:['seq.states.len()','roots','(n,a)','reference','n,a']
  };
  const measure=[],send=[];
  for(const {record,fields,from,each:axis} of steps){
    assert(Object.hasOwn(records,record));
    let count='1usize',call='',prefix='',suffix='';
    if(axis){
      const [size,items,pattern,element,value]=each[axis];
      assert.equal(element,record);
      count=size;
      prefix='for '+pattern+' in '+items+' {';
      suffix='}';
      call=value;
    }else if(from){
      assert(Object.hasOwn(countOf,from));
      call='&'+countOf[from];
    }else{
      const bindings=new Map(records[record].map(([role],i)=>[role,fields[i][0]]));
      call=roles(record).map(role=>{
        const source=bindings.get(role);
        if(name==='state')return '&s.'+source;
        assert(Object.hasOwn(root,source));
        return root[source];
      }).join(',');
    }
    const data=fields?.some(([,t])=>Array.isArray(wireTypes[t]))?call:'';
    measure.push('checked_add(('+count+').checked_mul(Extent::'+record+'('+data+')?)?)?');
    let write;
    if(record==='address')write='{let a='+call+';out.address(&a.offset,&a.digest);}';
    else write='out.'+record+'('+call+');';
    send.push(prefix+write+suffix);
  }
  return {measure:'0usize.'+measure.join('.'),send:send.join('\n')};
}
export function lower(program){
  const {continuation:wire}=program;
  const {domain}=program.equivalence.substitutions.persistence;
  assert.deepEqual(domain,demand(program));
  const projection=name=>region(name,domain.regions[name],wire.records,wire.types);
  const state=projection('state'),root=projection('checkpoint');
  return [codec(wire,program.equivalence.observation,domain),
    'fn layer_extent(s:&State,full:usize,lanes:usize)->Option<usize>{Some('+state.measure+')}',
    'fn root_extent(chat:&chat::Chat)->Option<usize>{let seq=&chat.sequence;Some('+root.measure+')}',
    'fn layer_payload(out:&mut Record,s:&State,full:usize,tail:&[f16],sealed:&mut Sealed){',state.send,'}',
    'fn root_payload(out:&mut Record,chat:&chat::Chat,roots:&[(usize,Address)]){let seq=&chat.sequence;',root.send,'}',''].join('\n');
}
export function check(program,source,kappa){
  const rule=program.equivalence.substitutions.persistence;
  const {relation,domain,evidence,bindings,...extra}=rule;
  assert.deepEqual(extra,{});
  assert.equal(relation,'borrowed ordered product');
  assert.deepEqual(domain,demand(program));
  const old=JSON.parse(readFileSync(source));
  assert.equal(old.modelKappa,program.provider);
  assert.equal(evidence,kappa(readFileSync(source)));
  assert.deepEqual(Object.keys(bindings).sort(),files);
  for(const [file,[before,after]] of Object.entries(bindings)){
    assert.equal(before,old.artifacts[file]);
    assert.equal(after,kappa(readFileSync(file)));
  }
  const prior=kappa(Buffer.from(codec(program.continuation,program.equivalence.observation)));
  assert.equal(prior,old.artifacts[unit]);
  return {domain,evidence,bindings,prior,current:kappa(Buffer.from(lower(program)))};
}


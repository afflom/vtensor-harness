// The released decoder supplies equations keyed by mathematical identity.
// Only the physical terminal knows the register layout. Intermediate
// values are indexed folds shared with the other numerical programs.
import assert from 'node:assert/strict';
import {indexed} from './indexed.mjs';

export function packetName(id) {
  assert.match(id,/^blake3:[a-f0-9]{64}$/);
  return 'P'+id.slice(7);
}

const names=o=>Object.keys(o).sort();
const fields=(o,list)=>assert.deepEqual(names(o),list.sort(),'unbound activation field');
const scalar=name=>[name,'f32','value',[]];
const lane=['input','f32','read',['lane']];
const axis=['lane',['input']];
const reduction=(type,next)=>[['carry',type,['zero',type],next]];
const allowed=new Set(['abs','chooseGreater','finite','nearestAway','nearestEven',
  'nearestEvenBfloat','binary16','f32','s8','i16']);
const limits={negativeLimit:'-(i8::MAX as f32)',positiveLimit:'i8::MAX as f32',one:'1.0_f32'};

// Compile the free scalar dependencies of a term as ordered value ports.
// No graph-supplied variable name appears in the generated program.
function free(term) {
  if(typeof term==='string')return [term];
  assert.ok(Array.isArray(term)&&term.length===3&&['mul','div'].includes(term[0]),'unknown activation arithmetic');
  return [...new Set(term.slice(1).flatMap(free))];
}

function plan(e,layout,compile) {
  const {lanes,view}=layout;
  const inputs=new Map([['input','x'],...Object.entries(limits)]);
  const stack=new Set(),steps=[];
  const define=(name,form,output)=>{
    const args=form.ports.map(([source,,,shape])=>{
      if(source===output?.name)return '&mut '+output.id;
      const value=resolve(source);
      return shape.length&&source!=='input'?'&'+value:value;
    });
    const program=compile(form);
    const call=program.symbol+'('+args.join(',')+')?';
    const id=output?.id??'a'+inputs.size;
    if(output)steps.push('let mut '+id+'=[0'+output.type+';'+output.length+'];',call+';');
    else steps.push('let '+id+'='+call+';');
    inputs.set(name,id);
    return id;
  };
  function resolve(name) {
    if(inputs.has(name))return inputs.get(name);
    assert.ok(!stack.has(name),'cyclic activation dependency');
    stack.add(name);
    let id;
    if(name==='peak') {
      assert.ok(['maxAbs','firstSignedMaxAbs'].includes(e.peak),'unknown peak orientation');
      const magnitude=['abs','input'];
      const value=e.peak==='maxAbs'?magnitude:'input';
      id=define(name,{ports:[lane],axes:[axis],reduce:['lane'],nonempty:['lane'],
        state:reduction('f32',['chooseGreater',magnitude,['abs','carry'],value,'carry']),result:'carry'});
    } else if(name==='inverse'||name==='scale') {
      const term=e[name],deps=free(term);
      assert.ok(Array.isArray(term)&&!deps.includes('input'),'invalid block scalar');
      for(const dep of deps)resolve(dep);
      if(term[0]==='div'&&['peak','scale'].includes(term[2]))
        steps.push('if '+resolve(term[2])+'==0.0{return Some('+zero+');}');
      id=define(name,{ports:deps.map(scalar),result:['finite',term]});
    } else if(name==='stored') {
      assert.ok(['binary16','binary32'].includes(e.store),'unknown scale representation');
      id=e.store==='binary32'?resolve('scale'):
        define(name,{ports:[scalar('scale')],result:[e.store,'scale']});
    } else if(name==='codes') {
      assert.ok(Array.isArray(e.code)&&e.code.length===2&&['nearestEven','nearestAway'].includes(e.code[0]));
      const deps=free(e.code[1]);
      assert.ok(deps.includes('lane')&&deps.includes('inverse'),'unscaled input');
      const ports=deps.filter(x=>x!=='lane').map(scalar);
      const replace=x=>Array.isArray(x)?x.map(replace):x==='lane'?'input':x;
      id=define(name,{ports:[lane,...ports,['dst','s8','write',['lane']]],axes:[axis],
        write:['lane'],result:replace(e.code)},{name:'dst',id:'codes',type:'i8',length:lanes});
    } else if(name==='sums') {
      assert.equal(e.sums,'orderedSigned16');
      id=define(name,{ports:[['codes','s8','read',['part','item']],['dst','i16','write',['part']]],
        axes:[['part',['dst']],['item',['codes','dst']]],outer:['part'],reduce:['item'],
        nonempty:['part','item'],state:reduction('i16',['add','carry',['as_i16','codes']]),result:'carry'},
        {name:'dst',id:'totals',type:'i16',length:'SUMS'});
    } else assert.fail('unknown activation dependency '+name);
    stack.delete(name);
    inputs.set(name,id);
    return id;
  }

  if(view==='Dense') {
    fields(e,['copy']);
    assert.ok(lanes===1&&['binary32','nearestEvenBfloat'].includes(e.copy),'incompatible scalar');
    const term=e.copy==='binary32'?['finite','value']:[e.copy,'value'];
    const f=compile({ports:[scalar('value')],result:term});
    return {type:'f32',arg:'f32',steps:['Some('+f.symbol+'(x)?)']};
  }
  const sums=view==='Grouped';
  assert.ok(sums||view==='Eight','unsupported activation view');
  fields(e,['peak','scale','inverse','store','code',...(sums?['sums']:[])]);
  const zero='(0.0,[0i8;'+lanes+']'+(sums?',dual([0;SUMS])':'')+')';
  const output=[resolve('stored'),resolve('codes')];
  if(sums)output.push('dual('+resolve('sums')+')');
  assert.ok(inputs.has('peak'),'missing peak');
  steps.push('Some(('+output.join(',')+'))');
  return {type:sums?'Group':'Packet',arg:'&[f32;'+lanes+']',steps};
}

export function activationPrograms(spec,resolved,layouts,kappa) {
  const {equations,operations,input,arithmetic,coefficients,...contract}=spec;
  assert.deepEqual(contract,{onZeroDivisor:'zeroPacket',overflow:'reject',ownership:'immutablePerActivation'},
    'invalid activation contract');
  assert.deepEqual({input,arithmetic,coefficients},
    {input:'finite binary32',arithmetic:'binary32',coefficients:'signed byte'},'bad numerical domain');
  assert.ok(Array.isArray(operations)&&new Set(operations).size===operations.length&&
    operations.every(x=>allowed.has(x)),'unknown activation capability');
  assert.deepEqual(names(equations),[...layouts.keys()].sort(),'unbound activation demand');
  assert.deepEqual(names(equations),[...resolved.packets.keys()].sort(),'unreleased activation');
  const definitions=new Map(),kernels=[],cases=[];
  const compile=form=>{
    const f=indexed({axes:[],outer:[],reduce:[],write:[],state:[],...form},operations,kappa);
    definitions.set(f.identity,'#[inline(always)] '+f.source);
    return f;
  };
  for(const id of names(equations)) {
    const equation=equations[id];
    assert.equal(resolved.identity({input,arithmetic,coefficients,equation}),id,'changed packet law');
    assert.deepEqual(equation,resolved.packets.get(id),'incompatible activation');
    const layout=layouts.get(id);
    const {view,lanes}=layout;
    const {arg,type,steps}=plan(equation,layout,compile);
    const symbol='make_'+packetName(id).slice(1);
    kernels.push('#[inline(always)] pub fn '+symbol+'(x:'+arg+')->Option<'+type+'>{',...steps,'}');
    const dense=view==='Dense';
    const src=dense?'self.x.iter().copied()':'self.x.as_chunks::<'+lanes+'>().0.iter()';
    const checks=dense?[]:['assert_eq!(self.x.len()%'+lanes+',0);'];
    const acquire=equation.copy==='binary32'?'self.x.to_vec()':
      src+'.map(packed::'+symbol+').collect::<Option<Vec<_>>>().expect("invalid activation")';
    cases.push('PacketClass::'+packetName(id)+'=>{',...checks,'let data='+acquire+';',
      ...(equation.copy==='binary32'?[]:['r.packets+=1;']),
      ...(view==='Grouped'?['r.groups+=data.len();']:[]),
      'Key::'+view+'(Shared::new(data))},');
  }
  const packets=[...definitions.values(),...kernels,''].join('\n');
  const keys=['impl Packet<\'_>{',
    "fn materialize(&self,class:PacketClass,r:&mut resident::Receipt)->Key{match class{",
    ...cases,'}}}',''].join('\n');
  return {packets,keys};
}

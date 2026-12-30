// Physical facts are indexed by meaning after closure. A local name, JSON
// declaration order or the sequence of visits cannot grant an effect.
import assert from 'node:assert/strict';
const equal=assert.deepEqual;
const keys=(obj,expected)=>equal(Object.keys(obj).sort(),expected.split(' ').sort());
const tuple=(a,n)=>assert.ok(Array.isArray(a)&&a.length===n);
const unique=a=>assert.ok(Array.isArray(a)&&a.every(v=>typeof v==='string')&&new Set(a).size===a.length);

export function closure(relations,root,meaning) {
  const live=new Map(),visiting=new Set();
  function demand(id) {
    assert.ok(typeof id==='string'&&Object.hasOwn(relations,id),'unresolved physical dependency');
    if(live.has(id))return;
    assert.ok(!visiting.has(id),'cyclic physical requirement');
    visiting.add(id);
    const parents=relations[id];
    unique(parents);
    for(const parent of parents)demand(parent);
    const name=meaning(id);
    const before=new Set();
    for(const parent of parents) {
      const predecessor=live.get(parent);
      before.add(predecessor.id);
      for(const prior of predecessor.before)before.add(prior);
    }
    live.set(id,{id,name,before});
    visiting.delete(id);
  }
  demand(root);
  const facts=[...live.values()];
  // Equal ranks may contain independent, commuting controls only.
  return facts.sort((a,b)=>a.before.size-b.before.size||(a.name<b.name?-1:1));
}

// Physical obligations at the ABI boundary. These are target safety laws,
// independent of the names and representation of the admitted facts.
const obligations={
  ticks:['board','visible.context','counter.CNTVCT_EL0'],
  frequency:['board','counter.CNTFRQ_EL0'],
  dma:['queue','visible.devices'],
  publish:['distributor','visible.completion'],
  distribute:['distributor','group.distributor'],
  signal:['lane','visible.stores','pend.doorbell'],
  claim:['processor','visible.completion','wait.interrupt','claim.ICC_IAR1_EL1'],
  complete:['claimed','visible.completion','return.ICC_EOIR1_EL1','visible.context'],
  listen:['processor','mask.irq','visible.context','power.redistributor','group.doorbell',
    'clear.doorbell','enable.doorbell','control.ICC_SRE_EL1','visible.context',
    ['control.ICC_CTLR_EL1','control.ICC_PMR_EL1'],'control.ICC_IGRPEN1_EL1','visible.context']
};
function schedule(names,steps) {
  const required=new Set();
  let at=0;
  for(const step of steps) {
    const group=[step].flat();
    const active=names.slice(at,at+group.length);
    equal(active.map(p=>p.name).sort(),group.sort(),'incompatible effect or result');
    for(const v of active)for(const id of required)
      assert.ok(v.before.has(id),'missing physical predecessor');
    for(const v of active)required.add(v.id);
    at+=group.length;
  }
  equal(at,names.length,'excess physical effects');
}
export function resolve({observations:o,irq:g}) {
  keys(o,'timer facts interface demands');
  equal(o.timer,'arm,armv8-timer');
  equal(o.interface,{ICC_SRE_EL1:['enable',1],ICC_PMR_EL1:['priority',255],
    ICC_CTLR_EL1:['combined',0],ICC_IGRPEN1_EL1:['group',1]});
  keys(o.demands,Object.keys(obligations).join(' '));
  const dependencies=Object.fromEntries(Object.entries(o.facts).map(([key,f])=>{
    tuple(f,3);
    assert.ok(f.slice(0,2).every(x=>typeof x==='string'&&/^[A-Za-z0-9_]+$/.test(x)));
    return [key,f[2]];
  }));
  const used=new Set();
  const demands=Object.keys(o.demands).sort().map(abi=>{
    const request=o.demands[abi];
    tuple(request,2);
    const [owner,...law]=obligations[abi];
    equal(request[0],owner,'unowned observation');
    const plan=closure(dependencies,request[1],id=>o.facts[id].slice(0,2).join('.'));
    schedule(plan,law);
    const effects=plan.map(({id})=>{used.add(id);return o.facts[id].slice(0,2);});
    return {abi,effects};
  });
  equal(used.size,Object.keys(o.facts).length,'undemanded observation');
  const {doorbell,banks,routing,...spec}=g;
  equal(spec,{specification:'Arm IHI 0069H.b',compatible:'arm,gic-v3',interruptCells:3,
    group:128,enable:256,pend:512,clear:640,config:3072,route:24576,frame:65536,wake:20,type:8,
    registerBits:32,privateLines:32,signals:16,special:1020,trigger:{edge:1,level:4},
    distributor:{type:4,lines:[0,5],control:0,group:1,affinity:4,busy:31},
    redistributor:{sleep:1,asleep:2,last:4,vLpi:1,affinity:[32,32],frames:[2,4]}});
  assert.ok(Number.isInteger(doorbell)&&doorbell>=0&&doorbell<g.signals);
  equal(banks,{group:['preserve',1,1],clear:['pulse',1,1],enable:['pulse',1,1],
    config:['trigger',2,2],route:['affinity',64,0]});
  const lines=closure(routing,'enable',x=>x);
  schedule(lines,['config','route','group','clear','enable']);
  equal(Object.keys(routing).length,lines.length);
  return {demands,lines};
}

// Lower device banks from field geometry. For each device the owning
// processor publishes its source before exposing the enable bit.
export function linesRust(model) {
  const {irq:g}=model;
  const {lines}=resolve(model);
  const d=g.distributor,r=g.redistributor;
  const extracts=([offset,width],name)=>'((('+name+' >> '+offset+') & '+(2**width-1)+') as usize)';
  const body=lines.map(({name})=>{
    const [mode,bits,value]=g.banks[name];
    const stride=Math.max(g.registerBits,bits);
    const n=stride/bits;
    const address='base+'+g[name]+'+(id/'+n+')*'+stride/8;
    if(mode==='affinity')return 'put64('+address+','+value+');';
    const expr={trigger:'if trigger=='+g.trigger.edge+' { get(addr)|mask } else { get(addr)&!mask }',
      preserve:'get(addr)|mask',pulse:'mask'}[mode];
    assert.ok(expr);
    return 'let addr='+address+'; let mask='+value+'u32<<((id%'+n+')*'+bits+'); put(addr,'+expr+');';
  });
  return [
    'pub const DOORBELL:u32='+g.doorbell+';',
    'pub const PRIVATE:u32='+g.privateLines+';',
    'pub const SGI_FRAME:usize='+g.frame+';',
    'pub const TYPER:usize='+g.type+';',
    'pub fn line_count(value:u32)->usize { (('+extracts(d.lines,'value')+'+1)*'+g.registerBits+').min('+g.special+') }',
    'pub const DIST_TYPE:usize='+d.type+';',
    'pub fn redistributor_region(value:u64)->(usize,bool,usize){('+extracts(r.affinity,'value')+',value&(1<<'+r.last+')!=0,SGI_FRAME*if value&(1<<'+r.vLpi+')!=0 {'+r.frames[1]+'}else{'+r.frames[0]+'})}',
    'pub fn route_line(base:usize,id:usize,trigger:usize,get:fn(usize)->u32,put:fn(usize,u32),put64:fn(usize,u64)){',
    'assert!(id>=PRIVATE as usize&&id<'+g.special+'&&matches!(trigger,'+g.trigger.edge+'|'+g.trigger.level+'));',
    ...body,'}'
  ].join('\n')+'\n';
}

export function lower(model,{op,block,withRegister,lines}) {
  const {observations:o,irq:g}=model;
  const {demands}=resolve(model);
  const visibility={context:['isb'],completion:['dsb','sy'],devices:['dmb','sy'],stores:['dsb','ishst']};
  const bit=n=>'#0x'+(2**n).toString(16);
  for(const {abi,effects} of demands)block('prism_'+abi,()=>{
    const label=part=>'.Lprism_'+abi+'_'+part;
    const base=offset=>'[x0, #'+offset+']';
    const value=(n,use)=>withRegister(r=>{
      op('movz','w'+r,'#'+n);
      use(r);
    });
    const field=(offset,change)=>withRegister(r=>{
      const reg='w'+r;
      op('ldr',reg,base(offset));
      change(reg);
      op('str',reg,base(offset));
    });
    const idle=(offset,index)=>withRegister(r=>{
      lines.push(label('idle')+':');
      op('ldr','w'+r,base(offset));
      op('tbnz','w'+r,'#'+index,label('idle'));
    });
    const emit={
      counter:reg=>op('mrs','x0',reg),
      visible:domain=>op(...visibility[domain]),
      mask:()=>op('msr','DAIFSet','#2'),
      power:()=>{
        field(g.wake,r=>op('bic',r,r,bit(g.redistributor.sleep)));
        idle(g.wake,g.redistributor.asleep);
      },
      group:zone=>{
        if(zone==='distributor'){
          const d=g.distributor;
          field(d.control,r=>{for(const index of [d.affinity,d.group])op('orr',r,r,bit(index));});
          idle(d.control,d.busy);
        } else {
          op('add','x0','x0','#'+g.frame);
          field(g.group,r=>op('orr',r,r,bit(g.doorbell)));
        }
      },
      control:reg=>{
        const n=o.interface[reg][1];
        if(n===0)op('msr',reg,'xzr');
        else value(n,r=>op('msr',reg,'x'+r));
      },
      wait:()=>op('wfi'),
      claim:reg=>{
        op('mrs','x0',reg);
        op('cmp','x0','#'+g.special);
        op('b.hs','prism_'+abi);
      },
      return:reg=>op('msr',reg,'x0')
    };
    for(const bank of ['clear','enable','pend'])emit[bank]=()=>{
      if(bank==='pend')op('add','x0','x0','#'+g.frame);
      value(2**g.doorbell,r=>op('str','w'+r,base(g[bank])));
    };
    for(const [kind,resource] of effects)emit[kind](resource);
    op('ret');
  });
  const calls={ticks:'()->u64',frequency:'()->u64',dma:'()',publish:'()',distribute:'(base:usize)',
    listen:'(base:usize)',signal:'(base:usize)',claim:'()->u64',complete:'(id:u64)'};
  return '#[cfg(target_os="none")]\nextern "C" {\n'+
    demands.map(({abi})=>'pub fn prism_'+abi+calls[abi]+';').join('\n')+'\n}\n';
}

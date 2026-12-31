// Link the closed frame ABI. The model supplies logical bindings, never
// target source, executable paths, compiler arguments or macro bodies.
import assert from 'node:assert/strict';
const equal=assert.deepEqual;
const keys=(o,fields)=>equal(Object.keys(o).sort(),fields.split(' ').sort());

export function frameUnit({frameUnit:u,memory}) {
  keys(u,'target dialect runtime linkage interfaces configuration origins');
  equal(u.target,'aarch64-unknown-none');
  equal(u.dialect,'2021');
  equal(u.runtime,'freestanding');
  const c=u.configuration;
  equal(c,{symbol:'PRISM_CONFIG_SIZE',section:'prism.config',type:'usize',
    from:['observation','App','CONFIG_BYTES']});
  assert.ok(memory.sections.some(([name,mode,inputs])=>name===c.section&&mode==='load'&&inputs.includes(c.section)),'missing configuration section');
  equal(u.origins,{generated:'frame',runtime:'context'});
  const signature={
    alloc:['crate'],platform:['module'],lifecycle:['module'],protocol:['module','lifecycle'],
    runtime:['include','platform','protocol','alloc','lifecycle'],observation:['include','runtime']
  };
  const units=Object.keys(signature).sort();
  for(const table of [u.linkage,u.interfaces])equal(Object.keys(table).sort(),units);
  const active=new Set(),ordered=new Set();
  function demand(key) {
    assert.ok(Object.hasOwn(signature,key),'unknown compilation input');
    if(ordered.has(key))return;
    assert.ok(!active.has(key),'cycle in compilation dependencies');
    active.add(key);
    const [kind,...deps]=signature[key];
    equal(u.linkage[key],kind);
    const inputs=u.interfaces[key];
    assert.ok(Array.isArray(inputs));
    for(const input of [...inputs].sort())demand(input);
    equal([...inputs].sort(),deps.sort(),'unsatisfied ABI obligations');
    active.delete(key);
    ordered.add(key);
  }
  const [root,...value]=c.from;
  demand(root);
  equal([...ordered].sort(),units,'unused compilation inputs');

  const paths={runtime:'PRISM_RUNTIME',observation:'PRISM_MODEL'};
  const declaration={
    crate:key=>'extern crate '+key+';',
    module:key=>'mod '+key+';',
    include:key=>'include!(env!("'+paths[key]+'"));'
  };
  const source=['#![no_std]','#![no_main]',
    ...[...ordered].map(key=>declaration[u.linkage[key]](key)),
    '#[no_mangle]','#[link_section = ".'+c.section+'"]',
    'pub static '+c.symbol+': '+c.type+' = '+value.join('::')+';',''].join('\n');
  return {target:u.target,dialect:u.dialect,origins:u.origins,paths,symbol:c.symbol,source};
}

// Resolve physical entry alignment from the immutable field domain. Each
// address has exactly one word and there is no expansion by sign or gain.
// The orientation tables are the compiler's own finite bit action. The
// unsigned vector is the signed SDK relation at the identity orientation.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

export function alphabet(rule,units){
  assert.deepEqual(rule,{relation:'lossless packing',coordinate:'entry',order:'little',
    width:'entry bytes',alignment:'natural',actions:['magnitude','identity','evenParity'],
    preserve:['address','lane order','signed byte','consumer','integer bound','ordered joins']},
    'unknown alphabet equivalence');
  const tables=new Map();
  function add(name,lanes,count){
    assert.ok(Number.isSafeInteger(count)&&count>0&&[1,2,4,8].includes(lanes),'unrepresentable table');
    const view={name,bytes:lanes,count,alignment:lanes};
    if(tables.has(name))assert.deepEqual(tables.get(name),view,'incompatible projections');
    tables.set(name,view);
  }
  const maps={identity:'NEGATE',evenParity:'PARITY'};
  const records=[...units.values()].filter(u=>u.integer?.gain!==undefined);
  const entries=Math.max(...records.map(v=>v.integer.codes));
  for(const {integer:g} of records){
    add('MAGNITUDES',g.dimension,entries);
    assert.ok(Object.hasOwn(maps,g.action),'unbound orientation');
    add(maps[g.action],g.maskWidth,g.masks);
  }
  const plans=rule.actions.map(a=>tables.get(maps[a]??'MAGNITUDES'));
  assert.ok(plans.every(Boolean)&&new Set(plans).size===tables.size,'incomplete entry relation');
  const id='products/grid.bin';
  const grid=readFileSync(resolve(process.env.HARNESS||'../..','prism',id));
  assert.equal(createHash('sha256').update(grid).digest('hex'),
    JSON.parse(readFileSync('checks/generated.json'))[id],'unbound alphabet data');
  assert.equal(grid.length,entries*plans[0].bytes+plans.at(-1).count,'different alphabet domain');
  const source=[];
  for(const {name,bytes,count,alignment} of plans){
    const type='Aligned'+name;
    const row='[u8;'+bytes+']';
    const extent='['+row+';'+count+']';
    const values=name==='MAGNITUDES'
      ? '['+Array.from({length:count},(_,i)=>JSON.stringify([...grid.subarray(i*bytes,(i+1)*bytes)])).join(',')+']'
      : 'instruction::'+name;
    source.push('#[repr(C,align('+alignment+'))] struct '+type+'('+extent+');',
      'static '+name+':'+type+'='+type+'('+values+');',
      'const _:()=assert!(size_of::<'+type+'>()=='+bytes*count+');');
    if(name==='MAGNITUDES'){
      source.push('const _:()=assert!(GRID_BYTES=='+bytes*count+'&&VECTOR=='+bytes+');',
        '#[inline(always)] fn magnitude(i:usize)->'+row+'{MAGNITUDES.0[i]}');
    }else{
      source.push('impl core::ops::Index<usize> for '+type+'{type Output='+row+';',
        '#[inline(always)] fn index(&self,i:usize)->&Self::Output{&self.0[i]}}');
    }
  }
  return {source:source.join('\n')+'\n',plans};
}

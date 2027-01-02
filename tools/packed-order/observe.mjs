import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {replace} from '../ready/lower.mjs';
import {instrument} from './meter.mjs';
import {identity} from '../../src/prism/intent.mjs';

// Import precisely the shape enumeration and block ABI from the existing
// row oracle. Substitute the isolated visitor instance for table lookup.
async function oracle(){
  const [sizes,inputs]=['coefficient-grant','scaled'].map(k=>new URL('../'+k+'/rows.mjs?meter',import.meta.url).href);
  const hooks=registerHooks({load(url,ctx,next){
    const r=next(url,ctx);
    if(url!==sizes&&url!==inputs)return r;
    let s=Buffer.from(r.source).toString();
    if(url===sizes){
      assert(s.includes('const target='));
      s=s.slice(0,s.indexOf('const target='))+'export {shapes};';
    }else{
      const start=s.indexOf('function provider(file)'),bind=s.indexOf('bind({suffix,width');
      const end=s.indexOf('const [build,original,scaled]');
      assert(start>0&&bind>start&&end>bind);
      s=s.slice(0,start)+'export function fixture(memory,ops){const imports={env:{memory}};return {'+s.slice(bind,end);
      s=replace(s,'addresses=base+data.length','addresses=base+Math.ceil(data.length/word)*word');
      s=replace(s,'const strip=coordinates().bytes;', 'const strip=coordinates().bytes+1;');
      s=replace(s,"ops['prism_'+kind+'_'+suffix]",'ops[suffix]');
    }
    return {...r,source:s};
  }});
  try{
    return {...await import(sizes),...await import(inputs)};
  }finally{hooks.deregister();}
}

function extract(file,{module,stats}){
  assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),module);
  // Keep the linked module's initialized data, including the half conversion
  // table. Place the observer stack beyond that image before binding inputs.
  const mod=new WebAssembly.Module(readFileSync(file));
  const imports={};
  let memory,domain;
  for(const {module,name,kind,type} of WebAssembly.Module.imports(mod)){
    assert(['memory','function'].includes(kind));
    if(kind==='memory'){
      assert(!memory);
      domain=type;
      memory=new WebAssembly.Memory(type);
    }
    (imports[module]??={})[name]=kind==='memory'?memory:()=>{throw Error(name);};
  }
  new WebAssembly.Instance(mod,imports);
  const wat=execFileSync('bash',['-o','pipefail','-c',`
    wasm-tools print "$1" | LC_ALL=C awk -v names="$2" '
      BEGIN {n=split(names,a);for(i=1;i<=n;i++) keep["$" a[i]]=1}
      /^  \\(func / {show=($2 in keep)} show'`,'read',file,Object.keys(stats).join(' ')],{encoding:'utf8'});
  const programs=wat.trimEnd().split(/(?=^  \(func )/m).map(s=>instrument(s,domain));
  assert.deepEqual(programs.map(x=>x.id).sort(),Object.keys(stats).sort());
  return Object.fromEntries(programs.map(({id,wat,origin,variables,pages})=>{
    const binary=execFileSync('wasm-tools',['parse','-'],{input:wat});
    const compiled=new WebAssembly.Module(binary);
    return [id,{origin,observer:identity(wat),compiled,variables,memory,pages}];
  }));
}

export async function observe(root,folder){
  const {fixture,shapes}=await oracle();
  const results=join(root,'results');
  const read=name=>JSON.parse(readFileSync(join(results,name+'.json')));
  const {modules,records}=read('rows'),{sites}=read('linked');
  const programs=['control','candidate'].map((arm,i)=>extract(join(root,arm,'esm/wasm/wllama.wasm'),modules[i]));
  for(const [key,p] of Object.entries(programs[1]))assert.equal(p.origin,sites[key].body);
  const visits=[];
  for await(const shape of shapes(join(root,'control'),folder)){
    const {leaf,width,rows,suffix,data}=shape;
    const row=records[visits.length];
    assert.deepEqual({leaf,width,rows,suffix},{leaf:row.leaf,width:row.width,rows:row.rows,suffix:row.suffix});
    const one={...shape,rows:1,data:data.subarray(0,data.length/rows)};
    const charges=programs.map(p=>{
      const {compiled,variables,memory,pages}=p[suffix];
      memory.grow(pages);
      const {exports:ops}=new WebAssembly.Instance(compiled,{env:{memory}});
      const top=ops.stack.value=memory.buffer.byteLength;
      const run=fixture(memory,ops).bind(one);
      return row.widths.map((expected,i)=>{
        for(const k of variables)ops[k].value=0n;
        assert.equal(run(i+1).digest,expected);
        assert.equal(ops.stack.value,top);
        return Object.fromEntries(variables.map(k=>[k,Number(ops[k].value)]));
      });
    });
    visits.push(charges);
  }
  assert.equal(visits.length,records.length);
  const sources=programs.map(p=>Object.fromEntries(Object.entries(p).map(([k,{origin,observer}])=>[k,{origin,observer}])));
  return {modules:modules.map(m=>m.module),sources,visits};
}
if(import.meta.main)console.log(JSON.stringify(await observe(...process.argv.slice(2))));

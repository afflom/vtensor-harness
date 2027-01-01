// Price both sides of the permutation in the same isolated build. Keep
// the number of host calls invariant when the numerical loop changes.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import {transposeVisit} from './axes.mjs';

function build(directory,programs){
  const read=p=>readFileSync(p,'utf8');
  const put=(name,text)=>writeFileSync(join(directory,name),text);
  for(const file of ['rows.rs','symbols.rs','packed.rs','grid.bin','consequence.rs'])
    copyFileSync('prism/products/'+file,join(directory,file));
  put('disclosed.rs',read('prism/products/disclosed.rs')+'\npub mod packed;\n');
  const harness=read('tools/check-rank-rows.rs').split('#[no_mangle]')[0];
  for(const [name,body] of Object.entries(programs)){
    const entry='pub unsafe extern "C" fn prism_rank_row(';
    const params=body.slice(body.indexOf(entry)+entry.length,body.indexOf(') {',body.indexOf(entry)));
    const wrapper=params.includes('height: usize')?'':`
#[no_mangle]
pub unsafe extern "C" fn tile(${params}    height: usize,
) {
    let blocks = n / rows::LANES;
    for r in 0..height {
        let source = if raw.is_null() {raw} else {raw.add(r*blocks*stride)};
        prism_rank_row(n,stride,source,rank.add(r*blocks),inputs,xstride,count,out.add(r),pitch);
    }
}`;
    const source=wrapper?body+wrapper:replace(body,entry,entry.replace('prism_rank_row','tile'));
    put(name+'.rs',replace(source,'fn prism_rank_bytes()', 'fn '+name+'_bytes()')
      .replace('fn tile(', 'fn '+name+'_tile(').replace('#[no_mangle]\n'+entry,'#[inline(never)]\n'+entry));
  }
  put('lib.rs',replace(harness,'mod ranks;',Object.keys(programs).map(k=>'mod '+k+';').join('\n')));
  const path=join(directory,'visit.wasm');
  execFileSync('rustc',['--edition=2021','--target','wasm32-unknown-unknown','--crate-type','cdylib',
    '-C','target-feature=+simd128','-O',join(directory,'lib.rs'),'-o',path]);
  return readFileSync(path);
}

// Reuse the original checkpoint validation, Q8 construction, output ABI
// and reference hashes. Never replace a missing checkpoint with a fixture.
async function driver(width){
  const path=new URL('../scaled/rows.mjs?peers',import.meta.url).href;
  const hook=registerHooks({load(url,ctx,next){
    const result=next(url,ctx);
    if(url!==path)return result;
    const src=Buffer.from(result.source).toString();
    const section=(start,end)=>{
      const i=src.indexOf(start),j=src.indexOf(end,i);
      assert(i>=0&&j>i);
      return src.slice(i,j);
    };
    const prefix=replace(src.slice(0,src.indexOf('function provider(file)')),
      'const strip=coordinates().bytes;','const strip='+width+';');
    const setup=replace(section('const blocks=width/lanes','return (count,kind)=>'),
      'const memory=imports.env.memory;','');
    const prepare=replace(setup,'const bytes=output+word*strip*rows-base;',
      'const ranks=output+word*strip*rows; const bytes=ranks-base+rankBytes*blocks*rows;');
    return {...result,source:prefix+
      'export {operands};export function bind(memory,rankBytes,{data,rows,width}){'+prepare+
      'return {base,addresses,ranks,output,blocks,blockBytes,xstride,word,sha};}'};
  }});
  try{return await import(path);}finally{hook.deregister();}
}

async function measure(buildTree,dir){
  const record=name=>JSON.parse(readFileSync(join(dir,name+'.json')));
  const {binding,programs}=transposeVisit(record('emission'));
  const {placement}=binding;
  const scratch=mkdtempSync(join(tmpdir(),'placement-'));
  let raw;
  try{raw=build(scratch,programs);}finally{rmSync(scratch,{force:true,recursive:true});}
  const {instance:{exports:api}}=await WebAssembly.instantiate(raw);
  const {memory}=api;
  const names=Object.keys(programs);
  const sizes=names.map(k=>api[k+'_bytes']());
  assert.equal(new Set(sizes).size,1);
  const [rankBytes]=sizes;
  const {operands,bind}=await driver(placement.width);
  const fixtures=record('rows').observations,observations=[];
  for(const shape of await operands(buildTree)){
    const {width,rows,data,leaf}=shape;
    const {base,addresses,ranks,blocks,blockBytes,xstride,word,output,sha}=bind(memory,rankBytes,shape);
    const stored=new Uint8Array(memory.buffer,ranks,rankBytes*rows*blocks);
    const rawBytes=new Uint8Array(memory.buffer,base,data.length);
    const rowStride=data.length/rows;
    for(const [index,height] of placement.heights.entries()){
      const count=index+1;
      const {digest}=fixtures.find(r=>r.leaf===leaf&&r.columns===count);
      const scores=new Float32Array(memory.buffer,output,rows*count);
      const results=Object.fromEntries(names.map(k=>[k,{publish:[],borrow:[]}]));
      let published;
      for(const key of [...names,...names.toReversed()]){
        const execute=api[key+'_tile'];
        const tick=source=>{
          scores.fill(NaN);
          const start=performance.now();
          for(let i=0;i<rows;i+=height){
            execute(width,blockBytes,source?base+i*rowStride:0,ranks+i*rankBytes*blocks,addresses,xstride,count,
              output+i*word,rows,Math.min(rows-i,height));
          }
          const ms=performance.now()-start;
          assert.equal(sha(new Uint8Array(scores.buffer,output,scores.byteLength)),digest);
          return ms;
        };
        rawBytes.set(data);
        stored.fill(0);
        results[key].publish.push(tick(true));
        const bytes=sha(stored);
        if(key!=='weight'){
          published??=bytes;
          assert.equal(bytes,published);
        }
        rawBytes.fill(0);
        results[key].borrow.push(tick(false));
        assert.equal(sha(stored),bytes);
      }
      observations.push({leaf,count,height,digest,results});
    }
  }
  return {binding,module:createHash('sha256').update(raw).digest('hex'),rankBytes,observations};
}
if(import.meta.main)console.log(JSON.stringify(await measure(...process.argv.slice(2)),null,2));

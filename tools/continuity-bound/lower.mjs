// The upper-bound experiment is never imported by an application build.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,cpSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {join} from 'node:path';
import {close,finalUse} from '../../prism/obligations/final-use.mjs';
import {scope} from './consumer.mjs';
import {build} from '../debt/lower.mjs';
import {replace} from '../ready/lower.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import {identity} from '../../src/prism/intent.mjs';

export function profile(){
  const groups=JSON.parse(gunzipSync(readFileSync('prism/debt/events.json.gz')));
  return close(groups.filter(g=>g.role==='expert'));
}

export function project(schedule){
  const {source}=finalUse();
  return function lower(name,text){
    if(name==='placement.mjs'){
      // Equal extents form interval graphs. Preserve free slots at the
      // width of their granted region. No request can split an unrelated
      // class and strand its suffix. Allocate only on a real live miss.
      text=replace(text,'function grow(bytes,limit) {','function grow(bytes,limit,unit) {');
      text=replace(text,'const region={ptr,size:bytes};','const region={ptr,size:bytes,unit};');
      text=replace(text,'grow(units*size,limit)','grow(units*size,limit,size)');
      text=replace(text,'if (!(b.ptr%alignment)) return b;',
        'if (b.region.unit===size && !(b.ptr%alignment)) return b;');
      text=replace(text,'if (width-size>=padding(b.ptr,alignment))',
        'if (b.region.unit===size && width-size>=padding(b.ptr,alignment))');
      const from=text.indexOf('            const victims=resolve(size,exhausted);');
      const to=text.indexOf('}',from);
      assert(from>0&&to>from);
      return text.slice(0,from)+`            throw Error('Insufficient simultaneous placement '+[size,room(limit),reserved,limit]);\n`+text.slice(to);
    }
    if(name==='executable.mjs'){
      // This experiment admits only the existing encoded representation.
      // Keep the row kernel, column sharing and the two descriptor ports.
      const begin=text.indexOf('    const distance=p.at===');
      const end=text.indexOf('  return {\n    install(',begin);
      assert(begin>0&&end>begin);
      const [direct]=text.slice(begin,end).match(/return \[p.ptr,0\];/);
      return text.slice(0,begin)+ '    '+direct+'\n  }\n'+text.slice(end);
    }
    if(name!=='gather.mjs')return text;
    const marker='const executable=executionViews(';
    text=replace(text,marker,'const closed=('+scope.toString()+')('+JSON.stringify(schedule)+','+source+');'+marker);
    return replace(text,'      leases.complete();',`      leases.complete();
      if(role==='expert'){
        const retire=closed.visit(offsets.map(o=>selected.get(o)),stride);
        if(retire.length)pool.afterRead(()=>{
          for(const p of retire){
            leases.settle(p.offer);
            p.remove();
          }
        });
      }`);
  };
}
export async function generate(root){
  const schedule=profile();
  const {output,proof}=await build(join(root,'control'),project(schedule));
  return {output,owner:{worker:proof,base:prior.worker,wasm:prior.wasmSha256,
    profile:identity(schedule),program:finalUse().program}};
}
if(import.meta.main){
  const root=process.argv[2];
  const {output,owner}=await generate(root);
  cpSync(join(root,'control'),join(root,'candidate'),{recursive:true,force:false,errorOnExist:true});
  writeFileSync(join(root,'candidate/esm/index.js'),output);
  writeFileSync(join(root,'results/owner.json'),JSON.stringify(owner,null,2)+'\n',{flag:'wx'});
  console.log(owner);
}

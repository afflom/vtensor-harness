import {dictionary} from './dictionary.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,basename} from 'node:path';
import {build} from 'esbuild';
import {identity} from '../../src/prism/intent.mjs';
import parent from '../../prism/segments/lifecycle.json' with {type:'json'};
import {createHash} from 'node:crypto';

export const hash=s=>createHash('sha256').update(s).digest('hex');
const read=file=>readFileSync(file,'utf8');
function transform(path,artifact,lane){
  let text=read(path);
  const change=(a,b)=>{
    assert.equal(text.split(a).length,2,String(a));
    text=text.replace(a,()=>b);
  };
  switch(basename(path)){
    case 'placement.mjs':
      change('function release(ptr) {','function release(ptr,owner) {');
      change('    leases.delete(ptr);',`    if(block.offer!==owner||owner?.pinned)throw Error('Invalid browser operand lease');
    leases.delete(ptr);`);
      change('    regions.add(region);',`    low=Math.min(low,ptr);high=Math.max(high,ptr+bytes);
    regions.add(region);`);
      change('    prepare,release,',`    prepare,release,
    descriptor(ptr,end){
      if(end<=low||ptr>=high)return;
      for(const region of regions)if(ptr<region.ptr+region.size&&region.ptr<end)
        throw Error('Descriptor overlaps provider lease');
    },`);
      change('  const regions=new Set()', '  let low=Infinity,high=0;const regions=new Set()');
      break;
    case 'cells.mjs':
      change('    pool.vacate(p.ptr);','    pool.vacate(p.ptr,p.offer);');
      break;
    case 'residency.mjs':
      change('const joins=[];', 'const joins=[];let fence,joining=false;const disposers=new WeakMap();');
      change('function unlock() {',`function unlock() {
    fence?.barrier();
    if(joining)throw Error('Reentrant lease barrier');
    joining=true;
    try{`);
      change('    locks.clear();','    locks.clear();}finally{joining=false;}');
      change('const p={bytes,measure,retire,immutable};','const p={bytes,measure,immutable};disposers.set(p,retire);');
      change('      p.retire();',`      if(p.pinned||!entries.has(p))throw Error('Invalid retirement');
      disposers.get(p)(p);`);
      change("import {placement}", "import {ingress} from '../../tools/pins/ingress.mjs';import {placement}");
      change("let fence,joining=false;", "let fence,joining=false,transaction;");
      change('    afterRead(f){',`    descriptor(ptr,size,view){
      const end=ptr+size;
      if(!Number.isSafeInteger(size)||size<=0||!Number.isSafeInteger(end)||end>view.byteLength)
        throw Error('Invalid browser descriptor');
      layout.descriptor(ptr,end);
    },
    fence(f){
      if(fence)throw Error('Duplicate pool owner');
      fence=f;
      const abandon=ptr=>layout.release(ptr);
      const retire=p=>layout.release(p.block.ptr,p);
      function discard(p){
        if(!p.immutable||!locks.has(p)||p.block.offer!==p)
          throw Error('Invalid browser operand lease');
        fence.release(p);
        locks.delete(p);p.pinned=false;
        release(p);
        retire(p);
      }
      transaction=ingress({prepare,claim,heap:()=>heap(),abandon,retire,discard},f.costs);
      return {
        abandon,retire,reserve:transaction.reserve,place:transaction.place,
        complete:transaction.complete,finish:transaction.finish,
        settle(p){
          if(!joining)throw Error('Invalid browser operand lease');
          discard(p);
        }
      };
    },
    afterRead(f){`);
      change('unlock,release,claim,',`unlock,release(p){
      if(p.immutable&&entries.has(p))throw Error('Invalid browser operand lease');
      release(p);
    },claim,`);
      change('unpin(p){locks.delete(p);',`unpin(p){
      if(p.immutable||!locks.has(p))throw Error('Invalid browser operand lease');
      locks.delete(p);`);
      change('vacate(ptr){layout.release(ptr);}',`vacate(ptr,owner){
      if(owner?.immutable)throw Error('Invalid browser operand lease');
      if(!owner)fence?.barrier();
      layout.release(ptr,owner);
    }`);
      const install=text.slice(text.indexOf('    install(src,'),text.indexOf('    resize(limit)'));
      assert(install.includes('dst.set(src,ptr);'));
      change(install,'    install(...args){return transaction.install(...args);},\n');
      break;
    case 'executable.mjs':
      change('executionViews(pool,resize)','executionViews(pool,resize,leases)');
      change("      pool.vacate(ptr);\n      throw Error", "      leases.abandon(ptr);\n      throw Error");
      change('    const witness=()',`    try{leases.writer(ptr,rankBytes);}catch(error){leases.abandon(ptr);throw error;}
    const witness=()`);
      change('const offer=pool.claim(rankBytes,()=>({restore:source,write:0}),()=>{',
        'const offer=pool.claim(rankBytes,()=>({restore:source,write:0}),owner=>{');
      change('      pool.vacate(ptr);\n    },ptr,true);','      leases.retire(owner);\n    },ptr,true);');
      change('pool.unpin(offer);pool.release(offer);pool.vacate(ptr);','leases.settle(offer);');
      change('pool.unpin(old);pool.release(old);pool.vacate(raw);','leases.settle(old);');
      change('p.offer=offer;p.sealed=true;','p.offer=offer;p.sealed=true;leases.promote(p,old);');
      change('      const h=heap();','      const h=heap();pool.descriptor(dest,slots*2*word,h);');
      break;
    case 'gather.mjs':{
      const {record,encoded}=artifact;
      const guest='import {verification,spawn} from "../../tools/pins/lanes.mjs";'+'import {guest,ownership} from "../../tools/pins/owner.mjs";'+
        'const decide=guest('+JSON.stringify(record)+',Uint8Array.from(atob('+JSON.stringify(encoded)+'),c=>c.charCodeAt(0)),'+JSON.stringify(record.wasm)+');';
      change('export { receive, payloadReady };',guest+
        'export {payloadReady};export function receiveFixed(frame,name,offset,size,role){'+
        'const view=receive(frame,name,offset,size,role);'+
        'if(!decide(typeof name==="string",Number.isSafeInteger(offset)&&offset>=0,true,false).acquire)throw Error("Unbound fixed operand");return new Uint8Array(view.buffer.transferToFixedLength());}');
      const {source,record:{width,bytes,prefix}}=dictionary();
      change('const executable=executionViews(pool,delta=>{residentBytes+=delta;});',
        'const catalog=resolver('+JSON.stringify({width,bytes,prefix})+',(leaf,viewAddress)=>('+source+'));'+
        'const team=verification(()=>spawn('+JSON.stringify(lane)+'));'+
        'const leases=ownership(decide,pool);const executable=executionViews(pool,delta=>{residentBytes+=delta;},leases);');
      change('pool.describe(executable.stats);','pool.describe(()=>({...executable.stats(),...leases.stats(),...catalog.stats,...team.stats}));');
      change('import {executionViews}', 'import {resolver} from "../../tools/pins/resolve.mjs";import {executionViews}');
      change('  return async (name, base,','  return leases.run(async (name, base,');
      change('    pool.unlock();','');
      change('    const tensor = address(',`    offsets=offsets.slice();
    if(route)route=route.slice();
    if(ranks)ranks={...ranks,prices:ranks.prices.slice()};
    const tensor = address(`);
      change('    const response = missing.length ? await read(name, missing, stride, role) : [];',`    leases.demand(tensor,selected);
    let response=[],generation=sources.get(tensor);
    if(missing.length){
      const first=!generation;
      if(first)response=await read(name,missing.slice(),stride,role);
      if(role==='expert'){
        await payloadReady;
        if(first){generation=catalog.open(response,name,base,stride);team.admit(response.lanes);}
        response={...catalog.select(generation,missing,name,stride,first),projection:response.projection};
      }
    }`);
      const capability=text.slice(text.indexOf("        if (role !== 'expert' || !response"),text.indexOf('        if (route != null && route.length'));
      assert(capability.includes('Unexpected expert capability'));
      change(capability,"        if(!generation)throw Error('Unexpected expert capability');\n");
      change('confirm({role,stride,operands,','confirm({selection:response.receipt,role,stride,operands,');
      // View identity is now produced locally and checked independently on the page.
      change("relative > length - stride ||\n        !equalKappa(view, viewAddress(payload,name,offset,stride,'expert'))",
        "relative > length - stride");
      change('          payloads.set(payload,p);','          leases.publish(p,offer,payload);payloads.set(payload,p);');
      change('      const target=heap();', '      const target=heap();leases.acquire(tensor,selected,offsets,target,dest,(ranks?ranks.slots*2:offsets.length)*addressBytes);');
      change('missing, name, base, stride) {','missing, name, base, stride, place, team) {');
      change('selected,missing,name,base,stride);','selected,missing,name,base,stride,leases.place,team);');
      change('proof?.blob ?? Blob.prototype.slice.call','Blob.prototype.slice.call');
      change('proofs.set(relative,{payload:key,stride,blob});','proofs.set(relative,{payload:key,stride});');
      change('    const verified=[];'.trim(), 'const verified=[];let lastRead=started,tail=0;'+
        'const verify=team.batch(keys.reduce((n,k)=>n+Number(!spans.get(k).proof),0));');
      change('      const bytes = new Uint8Array(await Blob.prototype.arrayBuffer.call(blob));',
        '      let bytes = new Uint8Array(await Blob.prototype.arrayBuffer.call(blob));lastRead=performance.now();tail=0;');
      const hashBody=text.slice(text.indexOf('        const begin = performance.now();'),text.indexOf('        verified.push(key);'));
      assert(hashBody.includes('payloadKappa(bytes)'));
      change(hashBody,'        const verifiedLeaf=await verify(key,bytes);bytes=verifiedLeaf.bytes;hashMicros+=verifiedLeaf.micros;\n');
      change('known.set(key, bytes);','const grant=place(key,bytes);known.set(key,grant);tail+=grant.micros;');
      change('return {keys, verified, hashMicros, micros:', 'return {keys,verified,hashMicros,restoreMicros:Math.round((lastRead-started)*1000)+tail,micros:');
      change('Math.max(0,materialized.micros-materialized.hashMicros)','materialized.restoreMicros');
      change('for (const read of reads) if (read.status === "rejected") throw read.reason;',
        'for(const read of reads)if(read.status==="rejected"){team.stop(read.reason);throw read.reason;}');
      change('let placements=[];', '');
      change('placements=pool.prepare(pending.size,stride);','leases.reserve(pending,stride);');
      change("          if (!placements.length) throw Error('Unadmitted executable view');",'');
      change('},placements.pop());','},payload);');
      change("if (placements.length) throw Error('Unused executable placement');","leases.complete();");
      change('for (const ptr of placements) pool.vacate(ptr);','leases.finish();');
      change('      const refs=new Uint32Array(target.buffer','      if(!ranks){const refs=new Uint32Array(target.buffer');
      change('refs[i]=selected.get(offset).physical.ptr;','refs[i]=selected.get(offset).physical.ptr;}');
      change('    }\n  };\n}', '    }\n  });\n}');
      break;
    }
    default:throw Error('Unknown browser specialization');
  }
  return text;
}
export async function bundle(artifact,format='iife'){
  const edits=new Map();
  const lane=artifact&&(await build({entryPoints:[resolve('tools/pins/lane.mjs')],
    bundle:true,format:'iife',minify:true,write:false})).outputFiles[0].text;
  const plugins=artifact?[{name:'operand-ownership',setup(b){
    b.onLoad({filter:/\/src\/prism\/(gather|residency|executable|placement|cells)\.mjs$/},({path})=>{
      const contents=transform(path,artifact,lane);
      edits.set(basename(path),identity(contents));
      return {contents,loader:'js'};
    });
  }}]:[];
  const result=await build({entryPoints:[resolve('src/prism/gather.mjs')],bundle:true,minify:true,format,
    globalName:format==='iife'?'PrismFrame':undefined,write:false,plugins});
  if(artifact)assert.deepEqual([...edits.keys()].sort(),['cells.mjs','executable.mjs','gather.mjs','placement.mjs','residency.mjs']);
  return result.outputFiles[0].text;
}
const marker=/^var LLAMA_CPP_WORKER_CODE = (.+);$/m;
export async function bindWorker(module,artifact){
  const prior=JSON.parse(module.match(marker)[1]);
  const source=await bundle();
  assert.equal(hash(module),parent.worker.moduleSha256);
  assert.equal(hash(prior),parent.worker.workerSha256);
  assert(prior.startsWith(source));
  const body=prior.slice(source.length);
  assert.equal(body.split('PrismFrame.receive(').length,2);
  const prelude=await bundle(artifact);
  const worker=prelude+body.replace('PrismFrame.receive(','PrismFrame.receiveFixed(');
  const transfer='frame.frames ? [] : [frame.buffer]';
  assert.equal(module.split(transfer).length,2);
  const next=module.replace(transfer,'frame.table ? [frame.table.buffer] : [frame.buffer]').replace(marker,()=> 'var LLAMA_CPP_WORKER_CODE = '+JSON.stringify(worker)+';');
  return {next,prelude,worker,proof:{modelKappa:parent.worker.modelKappa,moduleSha256:hash(next),workerSha256:hash(worker)}};
}

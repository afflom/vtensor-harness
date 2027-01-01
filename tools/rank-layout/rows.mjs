// Specialize the existing authenticated leaf driver to the rank producer
// and the borrow ABI. Reference and compact calls run on the original image.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {replace} from '../ready/lower.mjs';
import {compile} from '../column-domain/lower.mjs';
const {placement}=compile(JSON.parse(readFileSync(process.argv.pop())));
const driver=new URL('../scaled/rows.mjs',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const result=next(path,ctx);
  if(path!==driver.href)return result;
  let source=Buffer.from(result.source).toString();
  const change=(a,b)=>{source=replace(source,a,b);};
  change('const strip=coordinates().bytes;',
    "import {inspect} from '../rank-layout/image.mjs';\nconst strip="+(placement.width+1)+';');
  change('return {stats,module:sha(raw),bind',`
  const {record,probe}=inspect(file,raw);
  const rank=new WebAssembly.Instance(new WebAssembly.Module(probe),imports).exports.prism_rank_row;
  assert.equal(rank.length,9);
  return {stats,module:sha(raw),record,bind`);
  change('const bytes=output+word*strip*rows-base;',`
    const ranks=output+word*strip*rows;
    const rankStride=proof.groups*(coordinates().bytes+Uint8Array.BYTES_PER_ELEMENT)+Float32Array.BYTES_PER_ELEMENT;
    const span=blocks*rows*rankStride,bytes=ranks+span+word-base;`);
  change('const start=performance.now();',`
      const publish=kind==='publish',borrow=kind==='borrow';
      const guard=new Uint8Array(memory.buffer,ranks+span,word);
      if(publish)guard.fill(255);
      const raw=new Uint8Array(memory.buffer,base,data.length);
      const storage=new Uint8Array(memory.buffer,ranks,span);
      if(borrow)raw.fill(0);
      const before=borrow?sha(storage):undefined;
      const start=performance.now();
      if(publish||borrow){
        for(let i=0;i<rows;i++)rank(width,blockBytes,publish?base+i*blocks*blockBytes:0,
          ranks+i*blocks*rankStride,addresses,xstride,count,output+i*word,rows);
      }else`);
  change('assert(values.every(Number.isFinite));',`
      if(publish||borrow)assert(guard.every(x=>x===255));
      if(borrow){
        assert.equal(sha(storage),before);
        raw.set(data);
      }
      assert(values.every(Number.isFinite));`);
  change("const {digest}=calls[0](columns,'iq3');",`
    const {digest}=calls[0](columns,'iq3');
    assert.equal(calls[1](columns,'iq3').digest,digest);
    const publish=[[],[]],borrow=[[],[]];`);
  change('times[i].push(result.ms);',`
      times[i].push(result.ms);
      for(const [op,price] of [['publish',publish],['borrow',borrow]]){
        const item=calls[i](columns,op);
        assert.equal(item.digest,digest);
        price[i].push(item.ms);
      }`);
  change('columns,digest,times});','columns,digest,times,publish,borrow});');
  change('providers.map(({module,stats})=>({module,stats}))','providers.map(({module,stats,record})=>({module,stats,record}))');
  return {...result,source};
}});
try{await import(driver.href);}finally{hook.deregister();}

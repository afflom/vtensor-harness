// Invert the checked placement relation. Only operand ranges are image
// contents for this target. Gaps belong to other targets and stay sparse.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {constants} from 'node:buffer';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {getDefaultHighWaterMark} from 'node:stream';
import {basename,join,resolve,dirname} from 'node:path';
import {openSync,closeSync,readSync,writeSync,readFileSync,writeFileSync,copyFileSync,cpSync,
  mkdirSync,rmSync,linkSync,ftruncateSync,fsyncSync,fstatSync} from 'node:fs';
import {link} from '../../prism/obligations/volume.mjs';
import {checkPackage} from './check.mjs';
import {verify,paths} from '../shell/compile.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import checkpoint from '../../prism/qwen.json' with {type:'json'};
import released from '../../prism/shell/compiled.json' with {type:'json'};

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export function placement(){
  const program=fileURLToPath(new URL('./layout.py',import.meta.url));
  const data=execFileSync('python3',['-IB',program],{maxBuffer:constants.MAX_LENGTH});
  assert.equal(sha(data),pin.volume.layout);
  return data;
}
const file=(path,mode,run)=>{
  const fd=openSync(path,mode,0o600);
  try{return run(fd);}finally{closeSync(fd);}
};
function create(path,run){
  mkdirSync(path,{mode:0o700});
  try{return run(path);}
  catch(error){rmSync(path,{recursive:true,force:true});throw error;}
}
export function project(layout,sources,deliver,expected=pin,model=checkpoint){
  assert.equal(sha(layout),expected.volume.layout,'Unrecognized placement');
  const plan=link(model,expected.volume,JSON.parse(layout));
  assert.equal(plan.relation,expected.relation);
  assert.equal(plan.headerBytes,expected.headerBytes);
  assert.equal(sources.length,plan.shards.length);
  const scratch=Buffer.allocUnsafe(getDefaultHighWaterMark(false));
  const headers=Buffer.alloc(plan.headerBytes);
  let cursor=0;
  for(const [i,{header,runs}] of plan.shards.entries()){
    file(sources[i],'r',fd=>{
      const shard=model.shards[i],hash=createHash('sha256');
      const before=fstatSync(fd,{bigint:true});
      assert(before.isFile()&&before.size===BigInt(shard.bytes));
      let pos=0;
      function transfer(length,emit){
        while(length>0){
          const count=readSync(fd,scratch,0,Math.min(scratch.length,length),pos);
          assert(count>0,'Short checkpoint read');
          const range=scratch.subarray(0,count);
          hash.update(range);
          emit(range);
          pos+=count;
          length-=count;
        }
      }
      transfer(header,range=>{headers.set(range,cursor);cursor+=range.length;});
      for(const [start,end] of runs){
        let offset=start;
        transfer(end-start,range=>{deliver(offset,range);offset+=range.length;});
        assert.equal(offset,end);
      }
      assert.equal(pos,shard.bytes);
      assert.equal(hash.digest('hex'),shard.sha256,'Checkpoint digest mismatch');
      const after=fstatSync(fd,{bigint:true});
      for(const key of ['mtimeNs','ctimeNs','size'])assert.equal(after[key],before[key]);
    });
  }
  assert.equal(cursor,headers.length);
  const catalog=Buffer.from(JSON.stringify({...plan,headers:sha(headers)}));
  assert.equal(catalog.length,expected.catalogBytes);
  assert.equal(sha(catalog),expected.catalog);
  return {catalog,headers};
}

export function encode(layout,sources,destination,expected=pin,model=checkpoint){
  return create(destination,dir=>{
    const meta=join(dir,'site');
    mkdirSync(meta);
    const {catalog,headers}=file(join(dir,'prism.img'),'wx',fd=>{
      ftruncateSync(fd,expected.volume.size);
      const result=project(layout,sources,(start,range)=>{
        for(let i=0;i<range.length;){
          const written=writeSync(fd,range,i,range.length-i,start+i);
          assert(written>0,'Short image write');
          i+=written;
        }
      },expected,model);
      fsyncSync(fd);
      return result;
    });
    writeFileSync(join(meta,'catalog.json'),catalog,{flag:'wx'});
    writeFileSync(join(meta,'headers.bin'),headers,{flag:'wx'});
    return checkPackage(dir,expected,model);
  });
}

// The static server never exposes the model directory. The folder picker
// grants the three inputs to the application after the user selects model/.
// In this target the release service worker owns isolation and caching.
// Advertising shared memory on an uncontrolled document would allow the
// picker to proceed before the browser can serve the offline worker.
export function launcher(){
  const code=readFileSync('tools/image/start.py','utf8');
  const owns=/^ +self\.send_header\("Cross-Origin-Embedder-Policy", "require-corp"\)\n/gm;
  assert.equal(code.match(owns)?.length,1);
  return code.replace(owns,'');
}
export function bundle(destination,provide){
  return create(destination,dir=>{
    const site=join(dir,'site'),folder=join(dir,'model');
    assert.deepEqual(verify('.'),released);
    const all=paths(readFileSync('service-worker.js','utf8'));
    for(const item of new Set([...all,'build.json','config.json','service-worker.js',released.image.path])){
      const name=item==='./'?'index.html':item;
      mkdirSync(dirname(join(site,name)),{recursive:true});
      copyFileSync(name,join(site,name));
    }
    assert.deepEqual(verify(site),released);
    cpSync('pages/licenses',join(dir,'licenses'),{recursive:true});
    writeFileSync(join(dir,'start.py'),launcher(),{flag:'wx'});
    copyFileSync('tools/image/OFFLINE.md',join(dir,'README.md'));
    const result=provide(folder);
    writeFileSync(join(folder,'certificate.json'),JSON.stringify(result.certificate,null,2)+'\n',{flag:'wx'});
    return {application:released.address,...result};
  });
}

export function share(source,destination){
  return create(destination,dir=>{
    mkdirSync(join(dir,'site'));
    linkSync(join(source,'prism.img'),join(dir,'prism.img'));
    for(const name of ['headers.bin','catalog.json'])copyFileSync(join(source,'site',name),join(dir,'site',name));
    return checkPackage(dir);
  });
}
if(import.meta.main){
  const [mode,destination,input]=process.argv.slice(2);
  assert(process.argv.length===5&&['encode','share'].includes(mode),
    'Usage: encode.mjs encode NEW_BUNDLE CHECKPOINT_DIR | share NEW_BUNDLE PACKAGE');
  const result=bundle(resolve(destination),dir=>mode==='share'?share(input,dir):
    encode(placement(),checkpoint.shards.map(s=>join(input,basename(new URL(s.url).pathname))),dir));
  console.log(JSON.stringify(result,null,2));
}

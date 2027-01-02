import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {getDefaultHighWaterMark} from 'node:stream';
import {openSync,closeSync,fstatSync,readSync,readFileSync,writeFileSync,statSync,lstatSync,
  readdirSync,cpSync,linkSync,mkdirSync,rmSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};
import {publishedWorker} from '../worker-identity.mjs';
import numerical from '../../prism/volume/stream.json' with {type:'json'};
import release from '../../prism/worker.json' with {type:'json'};
import {replay} from '../volume/verify.mjs';
import {worker} from '../demand/outcomes.mjs';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

export function certify(image,metadata,expected=pin,checkpoint=model){
  const read=(file,size)=>{
    const path=join(metadata,file);
    assert.equal(statSync(path).size,size);
    return readFileSync(path);
  };
  const catalog=read('catalog.json',expected.catalogBytes);
  assert.equal(digest(catalog),expected.catalog);
  const plan=JSON.parse(catalog);
  assert.deepEqual(plan.volume,expected.volume);
  assert.equal(plan.relation,expected.relation);
  assert.equal(plan.volume.root,checkpoint.root);
  const headers=read('headers.bin',expected.headerBytes);
  assert.equal(digest(headers),plan.headers);
  assert.equal(plan.shards.length,checkpoint.shards.length);
  const fd=openSync(image,'r');
  try{
    const before=fstatSync(fd,{bigint:true});
    assert(before.isFile() && before.size===BigInt(plan.volume.size));
    const scratch=Buffer.allocUnsafe(getDefaultHighWaterMark(false));
    let offset=0;
    const sources=plan.shards.map(({header,runs},i)=>{
      const hash=createHash('sha256').update(headers.subarray(offset,offset+header));
      offset+=header;
      let bytes=header;
      for(const [start,end] of runs){
        for(let pos=start;pos<end;){
          const n=readSync(fd,scratch,0,Math.min(scratch.length,end-pos),pos);
          assert(n>0,'Short image read');
          hash.update(scratch.subarray(0,n));
          pos+=n;
          bytes+=n;
        }
      }
      const sha256=hash.digest('hex');
      assert.equal(bytes,checkpoint.shards[i].bytes);
      assert.equal(sha256,checkpoint.shards[i].sha256);
      return {bytes,sha256};
    });
    assert.equal(offset,headers.length);
    const after=fstatSync(fd,{bigint:true});
    for(const key of ['mtimeNs','ctimeNs','size'])assert.equal(after[key],before[key]);
    return {catalog:expected.catalog,headers:plan.headers,sources};
  }finally{closeSync(fd);}
}

export function pack(ui,image,map,destination){
  replay('prism/volume');
  assert.deepEqual(worker(ui),release);
  const source=realpathSync(image);
  assert(lstatSync(source).isFile());
  mkdirSync(destination,{mode:0o700});
  try{
    const site=join(destination,'site');
    const media=join(destination,'prism.img');
    // Fail on cross-device installs. Never copy or mutate the shared model.
    linkSync(source,media);
    cpSync(join(ui,'examples/main/dist'),site,{recursive:true});
    const cwd=process.cwd();
    try {
      process.chdir(site);
      assert.equal(publishedWorker(),release.workerSha256);
      const assets='_app/immutable/assets';
      const modules=readdirSync(assets).filter(name=>name.endsWith('.wasm'));
      assert.equal(modules.length,1);
      assert.equal(digest(readFileSync(join(assets,modules[0]))),numerical.wasmSha256);
    }finally{process.chdir(cwd);}
    cpSync('pages/licenses',join(site,'licenses'),{recursive:true});
    for(const name of ['catalog.json','headers.bin'])cpSync(join(map,name),join(site,name));
    cpSync('config.json',join(site,'config.json'));
    cpSync('tools/image/start.py',join(destination,'start.py'));
    const proof=certify(media,site);
    writeFileSync(join(destination,'certificate.json'),JSON.stringify(proof,null,2)+'\n');
    return proof;
  }catch(e){
    rmSync(destination,{recursive:true,force:true});
    throw e;
  }
}
if(import.meta.main)console.log(pack(...process.argv.slice(2)));

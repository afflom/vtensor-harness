// Export only the browser projection of a shared volume. The trusted
// catalog binds the logical views to physical addresses. A shift between
// two logical shards does not interrupt a contiguous physical transfer.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {closeSync,fstatSync,fsyncSync,ftruncateSync,lstatSync,mkdirSync,mkdtempSync,
  openSync,readFileSync,readSync,renameSync,rmSync,writeFileSync,writeSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {getDefaultHighWaterMark} from 'node:stream';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};
import {bundle} from './encode.mjs';
import {checkPackage} from './check.mjs';

function metadata(folder,name,size,digest){
  const path=join(folder,'site',name);
  const stat=lstatSync(path);
  assert(stat.isFile()&&stat.size===size,'Invalid '+name);
  const bytes=readFileSync(path);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),digest,name+' digest mismatch');
  return bytes;
}

export function transferPlan(folder,expected=pin,checkpoint=model){
  const {volume}=expected;
  assert(lstatSync(folder).isDirectory()&&lstatSync(join(folder,'site')).isDirectory());
  const catalog=metadata(folder,'catalog.json',expected.catalogBytes,expected.catalog);
  const plan=JSON.parse(catalog);
  assert.deepEqual(plan.volume,volume);
  assert.equal(plan.relation,expected.relation);
  assert.equal(volume.root,checkpoint.root);
  assert.equal(plan.shards.length,checkpoint.shards.length);
  const headers=metadata(folder,'headers.bin',expected.headerBytes,plan.headers);
  const runs=plan.shards.flatMap(s=>s.runs).sort(([a],[b])=>a-b);
  let position=volume.start;
  for(const [start,end] of runs){
    assert(start===position&&Number.isSafeInteger(end)&&end>start&&end<=volume.size,'Invalid physical partition');
    position=end;
  }
  assert.equal(position-volume.start,volume.bytes,'Incomplete physical partition');
  return {start:volume.start,end:position,size:volume.size,catalog,headers};
}

function transferOperands(file,destination,{start,end,size}){
  assert(lstatSync(file).isFile(),'Invalid image');
  const input=openSync(file,'r');
  try{
    const before=fstatSync(input,{bigint:true});
    assert(before.isFile()&&before.size===BigInt(size),'Invalid volume size');
    const output=openSync(destination,'wx',0o600);
    try{
      // Unowned offsets must stay zero even when the source holds other data.
      ftruncateSync(output,size);
      const scratch=Buffer.allocUnsafe(getDefaultHighWaterMark(false));
      for(let pos=start;pos<end;){
        const n=readSync(input,scratch,0,Math.min(end-pos,scratch.length),pos);
        assert(n>0,'Short image read');
        for(let sent=0;sent<n;){
          const written=writeSync(output,scratch,sent,n-sent,pos+sent);
          assert(written>0,'Short image write');
          sent+=written;
        }
        pos+=n;
      }
      fsyncSync(output);
    }finally{closeSync(output);}
    const after=fstatSync(input,{bigint:true});
    for(const k of ['size','mtimeNs','ctimeNs'])assert.equal(after[k],before[k],'Source changed');
  }finally{closeSync(input);}
}

export function transfer(folder,destination,expected=pin,checkpoint=model){
  assert.equal(lstatSync(destination,{throwIfNoEntry:false}),undefined,'Destination already exists');
  const plan=transferPlan(folder,expected,checkpoint);
  const pending=mkdtempSync(join(dirname(destination),'.prism-'));
  try{
    transferOperands(join(folder,'prism.img'),join(pending,'prism.img'),plan);
    mkdirSync(join(pending,'site'));
    writeFileSync(join(pending,'site','catalog.json'),plan.catalog,{flag:'wx'});
    writeFileSync(join(pending,'site','headers.bin'),plan.headers,{flag:'wx'});
    // Authenticate the actual receiving medium in logical order before
    // attaching the application. No source certificate crosses this boundary.
    const verified=checkPackage(pending,expected,checkpoint);
    return bundle(destination,target=>{
      renameSync(pending,target);
      return verified;
    });
  }finally{rmSync(pending,{recursive:true,force:true});}
}
if(import.meta.main){
  assert.equal(process.argv.length,4,'Usage: node tools/image/transfer.mjs MODEL_FOLDER NEW_BUNDLE');
  console.log(JSON.stringify(transfer(...process.argv.slice(2).map(p=>resolve(p))),null,2));
}

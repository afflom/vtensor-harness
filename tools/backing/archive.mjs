// Compile the current release around an installed model. Only a successful
// stream can publish a named archive. A pipe consumer must check its digest.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {closeSync,constants,fsyncSync,linkSync,lstatSync,mkdirSync,mkdtempSync,openSync,rmSync,writeFileSync} from 'node:fs';
import {bundle} from '../image/encode.mjs';
import {transferPlan} from '../image/transfer.mjs';
import {binding} from './seal.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};
import physical from '../../prism/backing/physical.json' with {type:'json'};

export function archive(folder,target,proof=physical,expected=pin,checkpoint=model){
  const {result,sha256,...extent}=proof;
  assert.deepEqual(extent,binding(expected,checkpoint));
  const {catalog,headers,start,end,size}=transferPlan(folder,expected,checkpoint);
  assert.deepEqual({start,end,size},{start:extent.start,end:extent.end,size:extent.size});
  assert.deepEqual(result.certificate.sources,checkpoint.shards.map(({bytes,sha256})=>({bytes,sha256})));
  assert.equal(result.certificate.catalog,expected.catalog);
  assert.equal(result.certificate.headers,JSON.parse(catalog).headers);
  const input=join(folder,'prism.img');
  assert(lstatSync(input).isFile(),'Invalid model file');
  const pipe=target==='-';
  if(!pipe)assert.equal(lstatSync(target,{throwIfNoEntry:false}),undefined,'Destination already exists');
  const scratch=mkdtempSync(join(pipe?tmpdir():dirname(target),'.prism-archive-'));
  const root=join(scratch,'release'),pending=join(scratch,'pending');
  let fd,out;
  try{
    const {application}=bundle(root,path=>{
      const meta=join(path,'site');
      mkdirSync(meta,{recursive:true});
      writeFileSync(join(meta,'catalog.json'),catalog);
      writeFileSync(join(meta,'headers.bin'),headers);
      return result;
    });
    fd=openSync(input,constants.O_RDONLY|constants.O_NOFOLLOW);
    out=pipe?1:openSync(pending,'wx',0o600);
    const writer=fileURLToPath(new URL('./archive.py',import.meta.url));
    const data=execFileSync('python3',['-IB',writer,root],{
      input:JSON.stringify({start,end,size,sha256}),stdio:['pipe','pipe','pipe',fd,out]
    });
    const info=JSON.parse(data);
    assert.equal(info.operandBytes,end-start);
    if(!pipe){
      fsyncSync(out);
      assert.equal(lstatSync(pending).size,info.bytes);
      linkSync(pending,target);
    }
    return {application,placement:extent.key,...info};
  }finally{
    if(fd!==undefined)closeSync(fd);
    if(!pipe&&out!==undefined)closeSync(out);
    rmSync(scratch,{recursive:true,force:true});
  }
}
if(import.meta.main){
  assert.equal(process.argv.length,4,'Usage: node tools/backing/archive.mjs MODEL_FOLDER NEW_TAR_OR_DASH');
  console.error(JSON.stringify(archive(resolve(process.argv[2]),process.argv[3]),null,2));
}

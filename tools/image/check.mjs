// Reconstruct the checkpoint digests from the browser grant alone.
// Trust the release's pin and model, never a certificate inside the grant.
import assert from 'node:assert/strict';
import {lstatSync} from 'node:fs';
import {join} from 'node:path';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};
import {certify} from './pack.mjs';

export function checkPackage(folder,expected=pin,checkpoint=model){
  const site=join(folder,'site'),image=join(folder,'prism.img');
  const paths=[image,join(site,'catalog.json'),join(site,'headers.bin')];
  function snapshot(){
    for(const path of [folder,site])assert(lstatSync(path).isDirectory(),'Expected a package directory');
    return paths.map(path=>{
      const info=lstatSync(path,{bigint:true});
      assert(info.isFile(),'Expected a local regular file');
      const {dev,ino,size,mtimeNs,ctimeNs}=info;
      return {dev,ino,size,mtimeNs,ctimeNs};
    });
  }
  const before=snapshot();
  const certificate=certify(image,site,expected,checkpoint);
  assert.deepEqual(snapshot(),before,'Package changed during verification');
  const logicalBytes=certificate.sources.reduce((n,s)=>n+s.bytes,0);
  assert.equal(logicalBytes,expected.volume.bytes+expected.headerBytes);
  const fileBytes=before.reduce((n,s)=>n+s.size,0n);
  assert.equal(fileBytes,BigInt(expected.volume.size)+BigInt(expected.catalogBytes)+BigInt(expected.headerBytes));
  return {root:checkpoint.root,logicalBytes,fileBytes:Number(fileBytes),certificate};
}
if(import.meta.main){
  assert.equal(process.argv.length,3,'Usage: node tools/image/check.mjs PACKAGE');
  console.log(JSON.stringify(checkPackage(process.argv[2]),null,2));
}

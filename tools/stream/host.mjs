// Rebind verified host objects independently of the numerical provider.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {readObjects,formatOf} from '../../node_modules/prism-code/src/uorc.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import previous from '../../prism/equations/result.json' with {type:'json'};
import {verify} from '../equations/verify.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
export function runtimeAsset(binary,build){
  assert.equal(sha(binary),build.executableSha256);
  const key=Buffer.from('runtime');
  const size=BigUint64Array.BYTES_PER_ELEMENT;
  // The admitted Node SEA stores length-prefixed asset names and values.
  const label=Buffer.alloc(size);
  label.writeBigUInt64LE(BigInt(key.length));
  const anchor=Buffer.concat([label,key]);
  const offset=binary.indexOf(anchor);
  assert(offset>=0&&offset===binary.lastIndexOf(anchor));
  const start=offset+anchor.length;
  const length=Number(binary.readBigUInt64LE(start));
  assert(length>0&&length<=binary.length-start-size);
  const asset=binary.subarray(start+size,start+size+length);
  const runtime=gunzipSync(asset);
  assert.equal(kappa(runtime),build.runtime);
  assert.equal(formatOf(runtime),6);
  return {asset,runtime};
}
export function host(binary,dir,build=previous.build){
  const [manifest,...objects]=readObjects(runtimeAsset(binary,build).runtime);
  const {entries,graph}=JSON.parse(Buffer.from(manifest));
  assert.equal(graph,build.modelKappa);
  assert.equal(entries.length,objects.length);
  mkdirSync(dir,{recursive:true});
  for(const [i,{path,kappa:digest}] of entries.entries()){
    assert.equal(kappa(objects[i]),digest);
    if(path==='lib/libvtensor_backend.so')continue;
    const [,name]=/^(?:bin|host-lib)\/([\w.-]+)$/.exec(path);
    assert(name!=='.' && name!=='..');
    writeFileSync(dir+'/'+name,objects[i],{flag:'wx',mode:0o755});
  }
}
if(import.meta.main){
  verify('prism/equations');
  host(readFileSync(process.argv[2]),process.argv[3]);
}

// Give the isolated row oracle access to the internal rank ABI. Add a
// single export on a private copy. Leave every code and data byte intact.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const name='prism_rank_row';
const sha=data=>createHash('sha256').update(data).digest('hex');

function uint(n){
  assert(Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff);
  const bytes=[];
  while(n>=128){bytes.push(n&127|128);n>>>=7;}
  return Buffer.from([...bytes,n]);
}
export function expose(raw,index){
  assert(WebAssembly.validate(raw));
  let cursor=8; // WebAssembly magic and version
  function read(){
    let value=0,scale=1;
    for(;;){
      const byte=raw.readUInt8(cursor++);
      value+=(byte&127)*scale;
      if(!(byte&128))return value;
      scale*=128;
    }
  }
  while(cursor<raw.length){
    const start=cursor;
    const section=raw.readUInt8(cursor++),size=read(),end=cursor+size;
    if(section===7){ // binary export section
      const count=read();
      const records=Buffer.concat([uint(count+1),raw.subarray(cursor,end),uint(name.length),Buffer.from(name),uint(0),uint(index)]);
      const result=Buffer.concat([raw.subarray(0,start+1),uint(records.length),records,raw.subarray(end)]);
      assert(WebAssembly.validate(result));
      return result;
    }
    cursor=end;
  }
  throw Error('Missing browser exports');
}
export function inspect(file,raw){
  const wat=execFileSync('bash',['-c',
    'set -eo pipefail; wasm-tools print "$1" | LC_ALL=C awk \'/^  \\(func /{keep=($2=="$prism_rank_row")}keep\'','rank',file],{encoding:'utf8'});
  const indices=[...wat.matchAll(/^  \(func \$prism_rank_row \(;(\d+);\)/gm)];
  assert.equal(indices.length,1);
  const index=Number(indices[0][1]);
  const probe=expose(raw,index);
  return {probe,record:{module:sha(raw),probe:sha(probe),index,wat}};
}

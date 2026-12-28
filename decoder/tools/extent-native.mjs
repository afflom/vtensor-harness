// The native file adapter exercises the exact same extent format and
// evaluator as the browser worker, reopening both after every position.
import {readSync,writeSync,openSync,closeSync,fsyncSync,fstatSync,ftruncateSync,
  mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {evaluate} from './extent-evaluation.mjs';
import {identity} from '../src/prism/intent.mjs';
import comparison from '../prism/decoder-comparison.json' with {type:'json'};

const scratch=mkdtempSync(join(tmpdir(),'prism-layer-'));
const provider={
  origin:'native layer trial',
  load(path){
    const [kind,key]=path.split('/');
    return new Uint8Array(readFileSync(kind==='decoder'?'dist/decoder.wasm':
      join(process.argv[2],'qwen',kind==='weight'?key:key+'.input')));
  },
  open(scope,create){
    const fd=openSync(join(scratch,scope),create?'wx+':'r+',0o600);
    return {
      getSize:()=>fstatSync(fd).size,
      read:(bytes,{at})=>readSync(fd,bytes,0,bytes.length,at),
      write:(bytes,{at})=>writeSync(fd,bytes,0,bytes.length,at),
      truncate:n=>ftruncateSync(fd,n),flush:()=>fsyncSync(fd),close:()=>closeSync(fd)
    };
  }
};
try{
  const results=[];
  for(const position of comparison.qwen.steps.keys()){
    const pin=results.at(-1)?.address;
    const result=await evaluate({position,pin,capacity:process.availableMemory()},provider);
    results.push(result);
    console.error('position',position,'restored bytes',result.restored);
  }
  console.log(JSON.stringify({comparison:identity(comparison),results},null,2));
}finally{rmSync(scratch,{recursive:true});}

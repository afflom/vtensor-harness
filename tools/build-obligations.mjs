// Generate in memory so verification and packaging consume the same bytes.
// The trusted build records the returned digests separately from the bundle.
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {compile} from '../prism/obligations/compile.mjs';
import {bind} from '../prism/obligations/instance.mjs';

export function buildObligations(reads){
  const {manifest,key,program}=compile(reads);
  const dir=mkdtempSync(join(tmpdir(),'prism-obligations-build-'));
  try{
    writeFileSync(join(dir,'graph.rs'),program);
    execFileSync('rustc',['--edition=2021','--target','wasm32-unknown-unknown',
      '--crate-type=cdylib','-Cpanic=abort','-O','graph.rs','-o','graph.wasm'],{cwd:dir,stdio:'inherit'});
    const bytes=readFileSync(join(dir,'graph.wasm'));
    const wasm=kappa(bytes),source=kappa(Buffer.from(program));
    const record={key,manifest,source,wasm};
    if(bind(record,bytes,wasm)([]).length)throw Error('Unproved initial read');
    return {record,bytes,program};
  }finally{rmSync(dir,{recursive:true,force:true});}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [input,destination]=process.argv.slice(2);
  if(!input||!destination)throw Error('Expected reads.json and a new output directory');
  const {record,bytes,program}=buildObligations(JSON.parse(readFileSync(input,'utf8')));
  const dir=resolve(destination);
  mkdirSync(dir);
  writeFileSync(join(dir,'graph.rs'),program);
  writeFileSync(join(dir,'graph.wasm'),bytes);
  writeFileSync(join(dir,'graph.json'),JSON.stringify(record)+'\n');
  const {key,source,wasm}=record;
  console.log(JSON.stringify({key,source,wasm}));
}

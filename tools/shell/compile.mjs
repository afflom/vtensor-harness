import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {identity} from '../../src/prism/intent.mjs';
import {realization} from '../../prism/obligations/shell.mjs';
import prior from '../../prism/volume/stream.json' with {type:'json'};

const sha=data=>createHash('sha256').update(data).digest();
const sri=bytes=>'sha256-'+sha(bytes).toString('base64');
const header='const __PRISM_RELEASE__=';
export function paths(script){
  const source=script.match(/\[(`\.\/`(?:,`[^`]+`)*),\.\.\./);
  assert(source,'Unknown precache roots');
  const roots=JSON.parse('['+source[1].replaceAll('`','"')+']');
  const files=Array.from(script.matchAll(/path:\x60([^\x60]+)\x60/g),m=>m[1]);
  const excluded=Array.from(script.matchAll(/!==\x60([^\x60]+)\x60/g),m=>m[1]).filter(p=>files.includes(p));
  assert.deepEqual(excluded.sort(),['config.json','sw.js'].filter(p=>files.includes(p)).sort());
  const list=[...roots,...files.filter(p=>!excluded.includes(p))];
  assert.equal(new Set(list).size,list.length);
  for(const path of list)assert(path==='./'||/^[a-zA-Z0-9._/-]+$/.test(path)&&
    !path.startsWith('/')&&!path.split('/').includes('..'));
  return list;
}

export function derive(root,script,mime,encode=gzipSync){
  const read=path=>readFileSync(join(root,path==='./'?'index.html':path));
  const links=new Set(Array.from(read('index.html').toString().matchAll(/(?:src|href)="\.\/(\_app\/immutable\/[^"]+)"/g),m=>m[1]));
  const {key,choose}=realization();
  const direct=[],chunks=[],known=new Map(),files=[];
  let logical=0,unique=0,transport=0,numerical=0;
  for(const path of paths(script)){
    const data=read(path),digest=sha(data).toString('hex'),size=data.length;
    const wasm=digest===prior.wasmSha256;
    if(wasm)numerical++;
    logical+=size;
    files.push([path,digest,size]);
    const [native,producer]=choose(path.startsWith('_app/immutable/'),links.has(path),wasm,known.has(digest));
    if(native){
      direct.push({path,integrity:sri(data)});
      transport+=size;
      continue;
    }
    const type=mime(path==='./'?'index.html':path);
    assert(type,path);
    if(producer){
      known.set(digest,{size,names:[]});
      chunks.push(data);
      unique+=size;
    }
    known.get(digest).names.push([path,type]);
  }
  assert.equal(numerical,1);
  assert(direct.length&&known.size);
  const bytes=Buffer.concat(chunks);
  const packed=encode(bytes);
  assert(gunzipSync(packed).equals(bytes));
  const image={path:'_app/'+sha(packed).toString('hex')+'.bin',integrity:sri(packed)};
  const records=[...known.values()];
  const program={direct,image,records};
  const address=identity({key,script:identity(script),program,files});
  const output=header+JSON.stringify({...program,address})+';\n'+script;
  return {packed,output,image,report:{key,address,logical,unique,transport,packed:packed.length,
    files:files.length,manifest:identity(files),direct:direct.length,records:records.length,
    largest:Math.max(...records.map(r=>r.size)),image}};
}
export function verify(root){
  const file=readFileSync(join(root,'service-worker.js'),'utf8');
  assert(file.startsWith(header));
  const split=file.indexOf('\n');
  const spec=JSON.parse(file.slice(header.length,split-1));
  const types=new Map(spec.records.flatMap(r=>r.names.map(([k,v])=>[k==='./'?'index.html':k,v])));
  assert.match(spec.image.path,/^_app\/[a-f0-9]{64}\.bin$/);
  // Replay the exact wire image. Deflate streams can differ by zlib version.
  const packed=readFileSync(join(root,spec.image.path));
  const {report,output,image}=derive(root,file.slice(split+1),name=>types.get(name),()=>packed);
  assert.equal(file,output);
  assert.equal(sri(packed),image.integrity);
  assert.equal(packed.length,report.packed);
  return report;
}
if(import.meta.main){
  const [dir,root]=process.argv.slice(2);
  const module=resolve(dir,'examples/main/.build/ui/apps/chat/node_modules/mime/mime.js');
  const {default:mime}=await import(pathToFileURL(module));
  const lookup=path=>mime.types[extname(path).slice(1)];
  const file=join(root,'service-worker.js');
  const script=readFileSync(file,'utf8');
  assert(script.includes('__PRISM_RELEASE__.address')&&!script.startsWith(header));
  const {packed,output,image}=derive(root,script,lookup);
  writeFileSync(join(root,image.path),packed,{flag:'wx'});
  writeFileSync(file,output);
  console.log(JSON.stringify(verify(root),null,2));
}

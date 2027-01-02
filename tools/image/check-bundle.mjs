// Read-only, run from a trusted release checkout. Neither the certificate
// nor executable code from the transferred folder supplies any authority.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {launcher} from './encode.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {verify,paths} from '../shell/compile.mjs';
import released from '../../prism/shell/compiled.json' with {type:'json'};
import {checkPackage} from './check.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

// The released shell declares its own closure. Resolve that list only
// from the trusted checkout, never from a transferred service worker.
function applicationFiles(){
  assert.deepEqual(verify('.'),released);
  const all=paths(readFileSync('service-worker.js','utf8'));
  return [...new Set([...all,'build.json','config.json','service-worker.js',released.image.path]
    .map(item=>item==='./'?'index.html':item))].sort();
}

// Different physical copies can realize the same offline application.
// Bind the actual model evidence, including placement, to the release.
function delivery(inputs,result){
  const program=identity({shell:released.address,launcher:sha(launcher()),inputs});
  const key=identity({program,root:result.root,certificate:result.certificate});
  return {key,program,application:released.address,...result};
}

export function checkBundle(dir,pin,model){
  const site=join(dir,'site');
  assert(lstatSync(dir).isDirectory()&&lstatSync(site).isDirectory(),'Invalid bundle directory');
  const start=join(dir,'start.py');
  assert(lstatSync(start).isFile()&&readFileSync(start,'utf8')===launcher(),'Launcher mismatch');
  const expected=applicationFiles();
  const found=[];
  function walk(folder){
    for(const entry of readdirSync(join(site,folder),{withFileTypes:true})){
      const name=folder+entry.name;
      if(entry.isDirectory())walk(name+'/');
      else{
        assert(entry.isFile(),'Unexpected application link or device');
        found.push(name);
      }
    }
  }
  walk('');
  assert.deepEqual(found.sort(),expected,'Application files differ');
  const inputs=expected.map(name=>{
    const path=join(site,name);
    const bytes=readFileSync(name);
    assert(lstatSync(path).size===bytes.length&&readFileSync(path).equals(bytes),'Application mismatch '+name);
    return [name,sha(bytes)];
  });
  return delivery(inputs,checkPackage(join(dir,'model'),pin,model));
}
if(import.meta.main){
  assert.equal(process.argv.length,3,'Usage: node tools/image/check-bundle.mjs BUNDLE');
  console.log(JSON.stringify(checkBundle(resolve(process.argv[2])),null,2));
}

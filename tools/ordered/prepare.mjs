// Only for paired qualification. Hold two names for each source during
// the comparison. No application code reads the trial certificate.
import assert from 'node:assert/strict';
import {linkSync,mkdirSync,lstatSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {compareStream} from '../image/stream-check.mjs';
import {lower} from './lower.mjs';
import grant from '../../prism/cover/grant.json' with {type:'json'};
export async function prepare(root,volume,sources){
  const dest=join(root,'ordered');
  const {binding:{plan}}=lower();
  mkdirSync(dest,{mode:0o700});
  try{
    for(const {name,size} of plan.files){
      const path=join(sources,name),info=lstatSync(path);
      assert(info.isFile()&&info.size===size);
      linkSync(path,join(dest,name));
    }
    const projected=await compareStream(dest,volume);
    const certificate=JSON.parse(readFileSync(join(volume,'certificate.json')));
    assert.deepEqual(certificate,grant.certificate);
    assert.deepEqual(projected.sourceDigests,certificate.sources.map(s=>s.sha256));
    writeFileSync(join(dest,'certificate.json'),JSON.stringify(certificate),{flag:'wx'});
    writeFileSync(join(root,'results','projection.json'),JSON.stringify(projected,null,2)+'\n',{flag:'wx'});
  }catch(error){rmSync(dest,{recursive:true,force:true});throw error;}
}
if(import.meta.main)await prepare(...process.argv.slice(2));

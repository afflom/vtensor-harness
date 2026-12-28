// Walk the import graph with the pinned build resolver. Source paths are
// relative to the package, including when dependencies are symlinked.
// Data artifacts are bound by their own numerical and release contracts.
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';

export async function decoderRuntime(directory){
  const root=resolve(directory);
  const {metafile}=await build({absWorkingDir:root,entryPoints:['src/prism/transition.mjs'],
    format:'esm',platform:'neutral',preserveSymlinks:true,bundle:true,write:false,metafile:true});
  const sources={};
  for(const path of Object.keys(metafile.inputs).sort()){
    if(path.startsWith('/')||path.split('/').includes('..')||
       metafile.inputs[path].imports.some(i=>i.external))throw Error('External decoder dependency');
    if(path.endsWith('.json'))continue;
    if(!/\.[cm]?js$/.test(path))throw Error('Unexpected decoder input '+path);
    sources[path]=kappa(readFileSync(join(root,path)));
  }
  return sources;
}
if(import.meta.main)console.log(JSON.stringify(await decoderRuntime('.'),null,2));

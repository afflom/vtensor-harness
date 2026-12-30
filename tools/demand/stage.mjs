// Derive both schedules from the qualified fixture. Only the order of
// independent experiments changes. Keep every admission and output check.
import assert from 'node:assert/strict';
import {constants,copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {runtimeAsset} from '../stream/host.mjs';

export function schedule(s){
  const replace=(key,text)=>{
    assert.equal(s.split(key).length,2,key);
    s=s.replace(key,()=>text);
  };
  const a=s.indexOf('    const pair='),b=s.indexOf('    const isolated='),c=s.indexOf('    await pool.join()');
  assert(a>0&&b>a&&c>b);
  const parallel=s.slice(a,b),serial=s.slice(b,c);
  replace(parallel+serial,`
    const phases={
      async overlap(){
${parallel}
        return overlap;
      },
      async isolated(){
${serial}
        return isolated;
      },
    };
    const order=process.argv.slice(2);
    assert.deepEqual([...order].sort(),Object.keys(phases).sort());
    const results={};
    for(const name of order)results[name]=await phases[name]();
    const {overlap,isolated}=results;
`);
  replace('const trace={...sdk,',`
const sources=new Map();
const trace={...sdk,providerLeaves(sample,activation){
  sdk.providerLeaves(sample,activation);
  if(!sources.has(activation)) sources.set(activation,[]);
  sources.get(activation).push(sample);
},`);
  replace('row.activity=activity.get(backend.activation);',`
          row.owner=owners.get(backend.activation);
          row.projections=sources.get(backend.activation)??[];
          sources.delete(backend.activation);
          row.activity=activity.get(backend.activation);`);
  replace('const trial={...verified,','const trial={order,...verified,');
  return s;
}

if(import.meta.main){
  const [tree,executable,evidence]=process.argv.slice(2);
  const {build}=JSON.parse(readFileSync(join(evidence,'result.json')));
  const {asset}=runtimeAsset(readFileSync(executable),build);
  const save=(name,bytes)=>writeFileSync(join(tree,name),bytes,{flag:'wx',mode:0o600});
  mkdirSync(join(tree,'.local/build/sea'),{recursive:true});
  copyFileSync(executable,join(tree,'.local/prism'),constants.COPYFILE_EXCL);
  save('.local/build/sea/host.uorc.gz',asset);
  save('tools/paired.mjs',schedule(readFileSync(join(tree,'tools/check-teams.mjs'),'utf8')));
}

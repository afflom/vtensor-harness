// Reuse the sealed projection compiler. Change the ownership relation of
// independent spans without changing the ordered selection or proof lanes.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import {manifest,admit} from '../family-grant/views.mjs';
import {compileScope,scope} from '../../prism/obligations/shard-grant.mjs';
import {directory,descriptor,byFile} from './views.mjs';
const url=new URL('../family-grant/lower.mjs?shards',import.meta.url);
const hook=registerHooks({load(file,ctx,next){
  const r=next(file,ctx);
  return file!==url.href?r:{...r,source:Buffer.from(r.source).toString()+'\nexport {base,lower};'};
}});
const parent=await import(url).finally(()=>hook.deregister());
export const {dispatch,laneProgram}=parent;
const additions={'vtensor.operand.cross_file_grants':'crossFileGrants',
  'vtensor.operand.cross_file_tables_bytes':'crossFileTableBytes'};
export const fields={...parent.fields,...additions},extra={...parent.extra,...additions};
export const derive=emission=>({...parent.derive(emission),scope:scope(),allow:compileScope()});

export function page(source){
  source=parent.page(source);
  const edit=(key,value)=>{source=replace(source,key,value);};
  edit('const dictionaries=(function receipts(',`const origins=(${directory})(${compileScope()});
  const dictionaries=(function receipts(`);
  // The queue serializes admissions. Reuse the very same span objects
  // indexed for fixed reads. A failed index closes the reader.
  edit('const job = tail.then(() => {','const job = tail.then(async () => {');
  const at='if (Array.isArray(offset)) return gather(blob, offset, size2, name, role);';
  edit(at,`if(pages?.catalog&&name!==undefined&&!origins.known(name,blob))
        origins.attach(name,blob,await indices.get(pages)(blob));
      `+at);
  edit('stride,await indices.get(pages)(blob))','stride,origins.members(tensor,name,blob))');
  edit('const frame=i?open(t,name,blob,undefined,t.stride).frame:first.frame;',
    `const {name:file,blob:source}=origins.owner(t);
      const frame=i?open(t,file,source,undefined,t.stride).frame:first.frame;
      frame.file=file;frame.extent=source.size;`);
  edit(manifest.toString(),descriptor.toString());
  return source;
}

export function admission(){
  return replace(admit.toString(),'const sorted=batch.slice().sort((a,b)=>a.start-b.start);',
    'for(const group of ('+byFile+')(name,batch)){const sorted=group.sort((a,b)=>a.start-b.start);')
    .replace(/\n\}$/,'\n  }\n}');
}
function lower(name,source){
  source=parent.lower(name,source);
  if(name==='resolve.mjs')return replace(source,'grantBatches:0',
    Object.values(additions).map(key=>key+':0').join(',')+',grantBatches:0');
  if(name!=='gather.mjs')return source;
  source=replace(source,manifest.toString(),descriptor.toString());
  source=replace(source,admit.toString(),admission());
  source=replace(source,'const key=address({modelKappa,name,base,stride,role});',
    'const key=address({modelKappa,name:frame.file,base,stride,role});');
  return replace(source,'const grant=catalog.open(frame,name,base,stride);',
    `const grant=catalog.open(frame,frame.file,base,stride);
            if(frame.file!==name){
              catalog.stats.crossFileGrants++;
              catalog.stats.crossFileTableBytes+=grant.table.byteLength;
            }`);
}
export const prelude=format=>parent.base.parent.bundle(format,{
  lower,modules(b){
    b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:dispatch(),loader:'js'}));
  }
});

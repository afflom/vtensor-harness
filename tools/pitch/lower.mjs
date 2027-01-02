// Specialize the same placement expression at all consumers of an
// acquisition. Proof identities, pinning, prices and reductions stay logical.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {coordinate} from '../../prism/obligations/pitch.mjs';
import {viewDomain,leafDomain} from '../../src/prism/physical-view.mjs';
import {replace} from '../ready/lower.mjs';

const url=new URL('../settle/lower.mjs?pitch',import.meta.url);
const hook=registerHooks({load(file,ctx,next){
  const r=next(file,ctx);
  return file!==url.href?r:{...r,source:Buffer.from(r.source).toString()+'\nexport {parent,lower};'};
}});
const base=await import(url).finally(()=>hook.deregister());
export const {fields,extra,prelude:prior}=base;
const domain='const physical=('+leafDomain+')('+coordinate()+');\n';
const use="import {views} from './volume.mjs';\n";

export function volume(){
  const code=readFileSync('src/prism/volume.mjs','utf8');
  const start=code.indexOf('    const parts=[metadata.slice(');
  const end=code.indexOf('    if(blob.size',start);
  assert(start>0&&end>start);
  return 'export const views=('+viewDomain+')('+coordinate()+');\n'+
    replace(code,code.slice(start,end),'    const blob=views.source(file,runs,metadata,position,header);\n    position+=header;\n');
}
export function startup(code){
  for(const name of ['source','blob'])
    code=replace(code,name+' instanceof Blob','views.owns('+name+')');
  code=replace(code,'Object.getPrototypeOf(request.source) === Blob.prototype','views.owns(request.source)');
  return use+replace(code,'Blob.prototype.slice.call(source,start,start+bytes)','views.read(source,start,start+bytes)');
}
export function reader(code){
  code=replace(code,'source:blob.slice(start,tensor.end)','source:views.grant(blob,start,tensor.end,stride)');
  code=replace(code,'Blob.prototype.slice.call(blob, start, start + length)','views.read(blob, start, start + length)');
  code=replace(code,'location.blob instanceof Blob','views.owns(location.blob)');
  assert.equal(code.split('blob instanceof Blob').length,4);
  return use+code.replaceAll('blob instanceof Blob','views.owns(blob)');
}
export const shards=code=>use+replace(code,'new Blob([writer.finish(first.alignment), ...parts])',
  'views.join([writer.finish(first.alignment), ...parts])');
export const split=code=>use+replace(code,'return new File(\n      [shardHeader, data],',
  'return views.join(\n      [shardHeader, data],');
export function dispatch(){
  const expr='Blob.prototype.slice.call(source.source,relative,relative+stride)';
  const source=base.dispatch();
  assert.equal(source.split(expr).length,3);
  return domain+source.replaceAll(expr,'physical.leaf(source.source,relative,stride)');
}
function lower(name,text){
  text=base.lower(name,text);
  if(!['resolve.mjs','gather.mjs','lane.mjs'].includes(name))return text;
  text=replace(text,'source instanceof Blob','physical.accepts(source,stride)');
  if(name==='lane.mjs')text=replace(text,'Blob.prototype.slice.call(source,relative,relative+stride)',
    'physical.leaf(source,relative,stride)');
  return domain+text;
}
export function prelude(format){
  return base.parent.bundle(format,{lower,modules(b){
    b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:dispatch(),loader:'js'}));
  }});
}

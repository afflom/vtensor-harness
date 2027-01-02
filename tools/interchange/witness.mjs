import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};
const driver=new URL('../scaled/rows.mjs',import.meta.url);
registerHooks({load(file,ctx,next){
  const result=next(file,ctx);
  if(file!==driver.href)return result;
  let s=Buffer.from(result.source).toString();
  const edit=(a,b)=>{s=replace(s,a,b);};
  edit('const strip=coordinates().bytes;', 'const strip='+String(projection.plan.placement.width+1)+';');
  edit('const table=new WebAssembly.Instance(mod,imports).exports.__indirect_function_table;',
    'const {__indirect_function_table:table,loanBytes,groupDots}=new WebAssembly.Instance(mod,imports).exports;');
  edit('const start=performance.now();','const start=loanBytes.value,prior=groupDots.value;');
  edit('const ms=performance.now()-start;','const bytes=Number(loanBytes.value-start),dots=Number(groupDots.value-prior);');
  edit('return {ms,digest:', 'return {bytes,dots,digest:');
  edit('[original,scaled].map(provider)','[provider(original)]');
  const a=s.indexOf("    const {digest}=calls[0]"),b=s.indexOf('\n  }\n}',a);
  if(a<0||b<a)throw Error('Missing observation');
  edit(s.slice(a,b),"    observations.push({...calls[0](columns,'compact'),suffix,width,rows,leaf,columns});");
  return {...result,source:s};
}});
await import(driver);

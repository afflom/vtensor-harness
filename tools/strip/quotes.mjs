// Independent diagnostic on the same rows and reversed column pointers.
// Run the admitted programs forward and then backward. The later pass
// is kept out of the first-pass selection, including for the incumbent.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {witnesses} from '../prices/demand.mjs';
const {programs,incumbent}=witnesses();
const symbols=programs.map(name=>name===incumbent?'iq3':name);
const driver=new URL('../scaled/rows.mjs',import.meta.url);
registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==driver.href)return result;
  let source=Buffer.from(result.source).toString();
  const begin=source.indexOf('    const {digest}=calls[0]');
  const end=source.indexOf('    observations.push(',begin);
  assert(begin>0&&end>begin);
  const work=`
    let digest;
    const programs=${JSON.stringify(symbols)};
    const times=calls.map(()=>programs.map(()=>[]));
    const order=programs.flatMap((op,index)=>calls.map((_,i)=>({op,index,i})));
    for(const {op,index,i} of order.concat(order.toReversed())){
      const result=calls[i](columns,op);
      digest??=result.digest;
      assert.equal(result.digest,digest);
      times[i][index].push(result.ms);
    }
`;
  source=source.slice(0,begin)+work+source.slice(end);
  const first=source.indexOf('  for(const line of execFileSync(');
  const last=source.indexOf('    const [name,id,dot,mul,ext]',first);
  assert(first>0&&last>first);
  const call=source.slice(first,last).trim().slice('for(const line of '.length,-2);
  source="import {grant} from '../strip/grant.mjs';\n"+source.slice(0,first)
    +"  const entries="+call+";\n  const grantBytes=grant(imports.env.memory,entries);\n  for(const line of entries){\n"+source.slice(last);
  source=source.replace('return {stats,module:', 'return {grantBytes,stats,module:')
    .replace('({module,stats})=>({module,stats})','({module,stats,grantBytes})=>({module,stats,grantBytes})');
  assert.equal(source.split('tools/scaled/inspect.sh').length,2);
  return {...result,source:source.replace('tools/scaled/inspect.sh','tools/strip/entries.sh')};
}});
await import('./rows.mjs');

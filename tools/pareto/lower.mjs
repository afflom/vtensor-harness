import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {admitted} from '../prices/demand.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {lower,removed} from './specialize.mjs';
export {lower};

function once(source,key,text){
  assert.equal(source.split(key).length,2,'Unbound provider edge: '+key);
  return source.replace(key,()=>text);
}
export function bind(cpp,c){
  const {code,proof}=lower();
  const {frontier}=proof.plan;
  cpp=once(cpp,admitted(),code);
  // Bind surviving arguments in their original order. Refuse a different
  // declaration, indirect expression or additional use of a removed symbol.
  const declarations=readFileSync(new URL('../../pages/route.patch',import.meta.url),'utf8')
    .split('\n').filter(line=>line.startsWith('+')).map(line=>line.slice(1)).join('\n');
  for(const {index,name} of removed.toReversed()){
    for(const prefix of ['extern void prism_quoted_tile(', 'prism_quoted_tile(type,']){
      const start=c.indexOf(prefix);
      assert(start>=0);
      assert.equal(c.indexOf(prefix,start+prefix.length),-1);
      const end=c.indexOf(');',start);
      assert(end>start);
      const call=c.slice(start,end);
      assert(declarations.includes(call+');'),'Unverified caller');
      const args=call.split(',');
      const [arg]=args.splice(index,1);
      if(prefix.startsWith('extern'))assert.equal(arg.trim(),'prism_row *');
      else{
        const symbols=arg.match(/prism_\w+/g);
        assert(symbols?.length&&symbols.every(s=>s.startsWith('prism_'+name+'_')));
        c=once(c,'extern prism_row '+symbols.join(', ')+';\n','');
      }
      c=once(c,call,args.join(','));
    }
    assert(!c.includes('prism_'+name+'_')&&!cpp.includes('prism_'+name+'_'));
  }
  if(!frontier.grantBytes){
    const allocation='if (prism_terms.size()<words) prism_terms.resize(words);';
    cpp=once(cpp,allocation,'if constexpr ('+frontier.grantBytes+' != 0) { '+allocation+' }');
  }
  return {cpp,c,proof:{...proof,units:identity({cpp,c})}};
}
if(import.meta.main){
  const [before,input,after,output]=process.argv.slice(2);
  const {cpp,c,proof}=bind(readFileSync(before,'utf8'),readFileSync(input,'utf8'));
  writeFileSync(after,cpp,{flag:'wx'});
  writeFileSync(output,c,{flag:'wx'});
  console.log(JSON.stringify(proof,null,2));
}

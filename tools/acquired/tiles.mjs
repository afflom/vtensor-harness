// Discriminate a cold quote from the adjacent unseen tile. The already
// qualified oracle authenticates the whole operand and links the actual
// row functions. Keep the column pointers, pitch and coefficient order.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import binding from '../../prism/dispatch/binding.json' with {type:'json'};

const oracle=new URL('../strip/quotes.mjs',import.meta.url);
const driver=new URL('../scaled/rows.mjs',import.meta.url);
const {rows,columns}=binding.input;
registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==oracle.href&&url!==driver.href)return result;
  let source=Buffer.from(result.source).toString();
  function edit(key,value){
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>value);
  }
  if(url===driver.href){
    edit('  const calls=providers.map(p=>p.bind(operand));',`
  const pitch=${rows},size=pitch*operand.data.length/operand.rows;
  assert(Number.isSafeInteger(size)&&size*2<=operand.data.length);
  const calls=providers.map(p=>[0,1].map(pass=>p.bind({...operand,rows:pitch,
    data:operand.data.subarray(size*pass,size*(pass+1))})));
  assert(strip>=${columns});`);
    edit('columns<=strip','columns<='+columns);
    edit('leaf,columns,digest,times','leaf,pitch,columns,digest,times');
  }else{
    edit('    let digest;', '    const digest=[];');
    edit('const result=calls[i](columns,op);',
      'const pass=times[i][index].length; const result=calls[i][pass](columns,op);');
    edit('digest??=result.digest;', 'digest[pass]??=result.digest;');
    edit('assert.equal(result.digest,digest);','assert.equal(result.digest,digest[pass]);');
  }
  return {...result,source};
}});
await import(oracle.href);

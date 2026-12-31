// The predecessor's fixture names the first reader 'a'. Disclose the
// actual restore event, then admit the second reader while the first I/O
// is still held open. Exercise both orders and both cancellation owners.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
for(const order of [['a','b'],['b','a']])for(const cancel of order){
  const url=new URL('../cohort/check.mjs?order='+order.join('')+'&cancel='+cancel,import.meta.url);
  const hooks=registerHooks({load(path,context,next){
    const result=next(path,context);
    if(path!==url.href)return result;
    let text=Buffer.from(result.source).toString();
    const bind=(before,after)=>{
      assert.equal(text.split(before).length,2);
      text=text.replace(before,()=>after);
    };
    bind('const gate=Promise.withResolvers()', 'const entered=Promise.withResolvers(),gate=Promise.withResolvers()');
    bind('reads.push(name);','reads.push(name);entered.resolve();');
    bind("const a=await peer('a'),b=await peer('b');",
      'const first=await peer('+JSON.stringify(order[0])+');await entered.promise;const second=await peer('+JSON.stringify(order[1])+');'+
      (cancel===order[0]?'const a=first,b=second;':'const a=second,b=first;'));
    bind("assert.deepEqual(reads,['a','b']);",'assert.deepEqual(reads,'+JSON.stringify(order)+');');
    if(cancel===order[1])bind("[['joined-restore',2]]","[['restore',2]]");
    return {...result,source:text};
  }});
  try{await import(url);}finally{hooks.deregister();}
}

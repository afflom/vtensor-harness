// Independent JavaScript consumer of the same admitted relation.
import assert from 'node:assert/strict';
export {compilePartition,quotient,residuals} from '../system/residuals.mjs';

// Generic execution of the compiled relation. Retain only text whose
// boundary remains undecided and the UTF-8 decoder's partial scalar.
export function scanner({initial,intervals,table},emit){
  let state=initial,start=0,cursor=0,mark=0,closed=false;
  const buffer=[];
  const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  function symbol(cp){
    let a=0,b=intervals.length;
    while(a+1<b){
      const i=a+Math.floor((b-a)/2);
      if(intervals[i][0]<=cp)a=i;
      else b=i;
    }
    return intervals[a][1];
  }
  function commit(){
    assert.ok(mark>start&&mark<=cursor,'invalid partition');
    emit(buffer.slice(start,mark).join(''));
    start=cursor=mark;state=initial;
  }
  function consume(final){
    while(cursor<buffer.length||final&&start<cursor){
      if(cursor===buffer.length){
        if(table[state].finish)mark=cursor;
        commit();
        continue;
      }
      const cp=buffer[cursor].codePointAt(0);
      const [save,next]=table[state].row[symbol(cp)];
      if(save==='prior')mark=cursor;
      cursor++;
      if(save==='end')mark=cursor;
      if(next===null)commit();
      else state=next;
    }
    if(start){
      buffer.copyWithin(0,start);buffer.length-=start;
      cursor-=start;mark-=start;start=0;
    }
  }
  return {
    push(bytes){
      assert.ok(!closed);
      closed=true;
      for(const scalar of decoder.decode(bytes,{stream:true}))buffer.push(scalar);
      consume(false);
      closed=false;
    },
    finish(){
      assert.ok(!closed);closed=true;
      for(const scalar of decoder.decode())buffer.push(scalar);
      consume(true);
    }
  };
}

// A provider-independent ordered partition of scalar values. The pinned
// ranges combine letters and marks. JS RegExp and Intl tables vary by host.
import tables from '../../prism/byte-domain.json' with {type:'json'};
import {identity} from './intent.mjs';

const ranges=tables.ranges.map(([start,kind])=>({start,kind}));
const folds=new Map(tables.lower);
const contractions=new Set(['s','t','re','ve','m','ll','d']);
export const alphabet=tables.alphabet;
export const partition=identity({tables,contractions:[...contractions],rule:'qwen4'});
function category(text,i){
  const code=text.codePointAt(i);
  if(code===undefined)return;
  let lo=0,hi=ranges.length;
  while(lo+1<hi){
    const mid=lo+Math.floor((hi-lo)/2);
    if(ranges[mid].start<=code)lo=mid;
    else hi=mid;
  }
  return ranges[lo].kind;
}
const after=(s,i)=>i+(s.codePointAt(i)>0xffff?2:1);
const newline=c=>c==='\n'||c==='\r';

function boundary(s,start){
  let i=after(s,start);
  if(s[start]==="'"){
    let value='';
    for(let end=i;end<s.length;){
      const cp=s.codePointAt(end);
      value+=String.fromCodePoint(folds.get(cp)??cp);
      end=after(s,end);
      if(contractions.has(value))return end;
      if(![...contractions].some(c=>c.startsWith(value)))break;
    }
  }
  const first=category(s,start);
  if(first==='N')return i;
  if(!newline(s[start])&&(first==='L'||category(s,i)==='L')){
    while(category(s,i)==='L')i=after(s,i);
    return i;
  }
  if(first==='P'||s[start]===' '&&category(s,i)==='P'){
    while(category(s,i)==='P')i=after(s,i);
    while(newline(s[i]))i++;
    return i;
  }
  let line,previous=start;
  for(i=start;category(s,i)==='S';){
    previous=i;
    i=after(s,i);
    if(newline(s[previous]))line=i;
  }
  if(line!==undefined)return line;
  return i<s.length&&previous!==start?previous:i;
}

export function* segments(text){
  if(typeof text!=='string'||!text.isWellFormed())throw Error('Expected Unicode scalar text');
  for(let start=0;start<text.length;){
    const end=boundary(text,start);
    if(end<=start)throw Error('Unresolved text boundary');
    yield text.slice(start,end);
    start=end;
  }
}

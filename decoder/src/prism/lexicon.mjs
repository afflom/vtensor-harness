// A GGUF byte alphabet and ordered pair relations lower to integer
// coordinates. Only compact byte views and typed indices survive admission.
import {field} from './context.mjs';
import {identity} from './intent.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {alphabet,segments,partition} from './segmentation.mjs';

const GGUF={uint32:4,int32:5,bool:7,string:8,array:9};
const normal=1,control=3,unused=5;
const encoder=new TextEncoder();
const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
function check(ok){if(!ok)throw Error('Incompatible lexical domain');}
function size(view,p){
  const n=Number(view.getBigUint64(p,true));
  check(Number.isSafeInteger(n)&&n>=0);
  return n;
}
function* strings(view,at,count){
  for(let i=0;i<count;i++){
    const n=size(view,at);
    at+=BigUint64Array.BYTES_PER_ELEMENT;
    check(n>0&&n<=view.byteLength-at);
    yield decoder.decode(new Uint8Array(view.buffer,view.byteOffset+at,n));
    at+=n;
  }
  check(at===view.byteLength);
}
function read(header){
  const fields={};
  function get(name,type){
    const v=field(header,'tokenizer.ggml.'+name,type);
    fields[name]=kappa(new Uint8Array(v.buffer,v.byteOffset,v.byteLength));
    return v;
  }
  const text=name=>[...strings(get(name,GGUF.string),0,1)][0];
  function array(key,type){
    const v=get(key,GGUF.array);
    check(v.getUint32(0,true)===type);
    const n=size(v,Uint32Array.BYTES_PER_ELEMENT);
    const at=Uint32Array.BYTES_PER_ELEMENT+BigUint64Array.BYTES_PER_ELEMENT;
    if(type===GGUF.string)return strings(v,at,n);
    check(n*Int32Array.BYTES_PER_ELEMENT===v.byteLength-at);
    return Int32Array.from({length:n},(_,i)=>v.getInt32(at+i*Int32Array.BYTES_PER_ELEMENT,true));
  }
  check(text('model')==='gpt2'&&text('pre')==='qwen4');
  for(const key of ['add_bos_token','add_eos_token','clean_spaces']){
    const v=get(key,GGUF.bool);
    check(v.byteLength===1&&v.getUint8(0)===0);
  }
  const end=get('eos_token_id',GGUF.uint32);
  check(end.byteLength===Uint32Array.BYTES_PER_ELEMENT);
  const tokens=array('tokens',GGUF.string),types=array('token_type',GGUF.int32);
  const merges=array('merges',GGUF.string);
  return {tokens,types,merges,eos:end.getUint32(0,true),source:identity(fields)};
}

// A priority queue orders applicable rewrites by the disclosed merge
// rank and then by the position of the left operand. A replacement only
// changes its two adjacent edges. Discard edges consumed by prior merges.
function* reduce(bytes,single,lookup){
  const queue=[];
  const before=(a,b)=>a.rank<b.rank||a.rank===b.rank&&a.left.index<b.left.index;
  function admit(left){
    const right=left?.next;
    if(!right)return;
    const hit=lookup(left.id,right.id);
    if(!hit)return;
    const edge={left,right,...hit};
    let i=queue.length;
    while(i){
      const parent=Math.floor((i-1)/2);
      if(!before(edge,queue[parent]))break;
      queue[i]=queue[parent];
      i=parent;
    }
    queue[i]=edge;
  }
  function take(){
    const head=queue[0],last=queue.pop();
    if(queue.length){
      let i=0;
      while(i*2+1<queue.length){
        let child=i*2+1;
        if(child+1<queue.length&&before(queue[child+1],queue[child]))child++;
        if(!before(queue[child],last))break;
        queue[i]=queue[child];
        i=child;
      }
      queue[i]=last;
    }
    return head;
  }
  let root,last;
  for(const [index,byte] of bytes.entries()){
    const node={index,id:single[byte],prior:last};
    if(last){last.next=node;admit(last);}
    else root=node;
    last=node;
  }
  while(queue.length){
    const {left,right,id}=take();
    if(left.next!==right)continue;
    const joined={prior:left.prior,next:right.next,index:left.index,id};
    left.next=right.next=undefined;
    if(joined.prior)joined.prior.next=joined;
    else root=joined;
    if(joined.next)joined.next.prior=joined;
    admit(joined.prior);
    admit(joined);
  }
  for(let cell=root;cell;cell=cell.next)yield cell.id;
}

function compile({tokens,types,merges,eos},ends){
  const count=types.length,terminal=new Uint8Array(count);
  const symbols=new Map([...alphabet].map((s,i)=>[s,i]));
  check(symbols.size===1<<Uint8Array.BYTES_PER_ELEMENT*8);
  const single=new Uint32Array(symbols.size);
  const seen=new Map(),words=[];
  const offsets=new Uint32Array(count+1);
  let total=0;
  for(const token of tokens){
    const i=seen.size;
    check(i<count&&!seen.has(token));
    seen.set(token,i);
    if(types[i]===normal){
      words.push(i);
      total+=token.length;
    }else check(types[i]===control||types[i]===unused);
    offsets[i+1]=total;
    check(offsets[i+1]===total);
  }
  check(seen.size===count&&ends.includes(eos));
  for(const id of ends){
    check(Number.isInteger(id)&&types[id]===control&&!terminal[id]);
    terminal[id]=1;
  }
  const pieces=new Uint8Array(total);
  for(const [token,id] of seen){
    if(types[id]!==normal)continue;
    let at=offsets[id];
    for(const c of token){
      check(symbols.has(c));
      pieces[at++]=symbols.get(c);
    }
    check(at===offsets[id+1]);
  }
  for(const [c,i] of symbols){
    const id=seen.get(c);
    check(types[id]===normal);
    single[i]=id;
  }
  const spans=new Map();
  for(const merge of merges){
    const [a,b,extra]=merge.split(' '),x=seen.get(a),y=seen.get(b),z=seen.get(a+b);
    check(extra===undefined&&[x,y,z].every(i=>types[i]===normal));
    const index=x*count+y;
    check(Number.isSafeInteger(index)&&!spans.has(index));
    spans.set(index,{rank:spans.size,id:z});
  }
  const pairs=Float64Array.from(spans.keys()).sort(),rank=new Uint32Array(pairs.length);
  const output=new Uint32Array(pairs.length);
  for(const [i,key] of pairs.entries()){
    const item=spans.get(key);
    rank[i]=item.rank;
    output[i]=item.id;
  }
  const order=Uint32Array.from(words);
  order.sort((a,b)=>compare(pieces,offsets,a,pieces.subarray(offsets[b],offsets[b+1])));
  return {pieces,offsets,terminal,single,order,pairs,rank,output};
}

function compare(pieces,offsets,id,x){
  const start=offsets[id],n=offsets[id+1]-start;
  for(let i=0;i<Math.min(n,x.length);i++){
    const delta=pieces[start+i]-x[i];
    if(delta)return delta;
  }
  return n-x.length;
}
function search(n,order){
  let lo=0,hi=n;
  while(lo<hi){
    const i=lo+Math.floor((hi-lo)/2),delta=order(i);
    if(!delta)return i;
    if(delta<0)lo=i+1;
    else hi=i;
  }
  return -1;
}
export function lexicon(header,ends){
  const inputs=read(header);
  const binding=identity({partition,source:inputs.source,ends});
  return executable(binding,compile(inputs,ends));
}
function executable(binding,tables){
  const {pieces,offsets,single,order,terminal,pairs,rank,output}=tables;
  const count=terminal.length;
  function lookup(a,b){
    const key=a*count+b;
    const i=search(pairs.length,i=>pairs[i]-key);
    if(i>=0)return {rank:rank[i],id:output[i]};
  }
  function* encode(text){
    for(const part of segments(text)){
      const x=encoder.encode(part);
      const hit=search(order.length,i=>compare(pieces,offsets,order[i],x));
      if(hit>=0)yield order[hit];
      else yield* reduce(x,single,lookup);
    }
  }
  function piece(id){
    check(Number.isInteger(id)&&id>=0&&id<count);
    return {stop:Boolean(terminal[id]),bytes:pieces.slice(offsets[id],offsets[id+1])};
  }
  const bytes=Object.values(tables).reduce((s,x)=>s+x.byteLength,0);
  return Object.freeze({binding,count,bytes,merges:pairs.length,encode,piece});
}

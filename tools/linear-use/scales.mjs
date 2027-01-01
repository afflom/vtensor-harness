// Reuse the real row loader. The only changed operand is the binary16
// field in a private copy of a block. Check all finite scale encodings,
// including both zeros. Reject both signs of infinity and NaN before
// writing a result. Trapping calls run after the successful rows.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
const rows=new URL('../scaled/rows.mjs',import.meta.url);

function exercise(kind){
  const op=ops['prism_'+kind+'_'+suffix];
  const scale=new Uint16Array(memory.buffer,base,1);
  const value=new Float16Array(memory.buffer,base,1);
  const result=new Float32Array(memory.buffer,output,1);
  const bits=new Uint32Array(memory.buffer,output,1);
  const extent=2**(Uint16Array.BYTES_PER_ELEMENT*8);
  const products=new Uint32Array(extent);
  const failures=new Map();
  const run=()=>op(lanes,blockBytes,base,addresses,xstride,1,output,rows);
  let accepted=0;
  for(let i=0;i<extent;i++){
    scale[0]=i;
    if(!Number.isFinite(value[0])){
      failures.set([i>>>(Uint16Array.BYTES_PER_ELEMENT*8-1),Number.isNaN(value[0])].join('/'),i);
      continue;
    }
    result[0]=NaN;
    run();
    assert(Number.isFinite(result[0]));
    products[i]=bits[0];
    ++accepted;
  }
  for(const code of failures.values()){
    scale[0]=code;
    result[0]=NaN;
    const before=bits[0];
    assert.throws(run,WebAssembly.RuntimeError);
    assert.equal(bits[0],before);
  }
  return {accepted,rejected:[...failures.values()],digest:sha(new Uint8Array(products.buffer))};
}
const inspect=`
  const samples=calls.flatMap(call=>['iq3','compact'].map(kind=>call(kind)));
  for(const result of samples)assert.deepEqual(result,samples[0]);
  observations.push({suffix,width,rows,leaf,...samples[0]});
`;
registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==rows.href)return r;
  const text=Buffer.from(r.source).toString();
  const region=(a,b)=>{
    const start=text.indexOf(a),end=text.indexOf(b,start);
    if(start<0||end<start)throw Error('missing linked oracle');
    return text.slice(start,end);
  };
  const inner=region('return (count,kind)=>{','\n  }};');
  const outer=region('  for(let columns=1;','\n}\nconsole.log');
  return {...r,source:replace(replace(text,inner,'return '+exercise.toString()+';'),outer,inspect)};
}});
await import(rows);

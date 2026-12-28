// Convert a validated, self-contained wasm32 guest to use the storage
// owner's unshared memory. No instruction, global or data segment changes.
// Linking is allowed only for an independently admitted image.
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';

const check=ok=>{if(!ok)throw Error('Incompatible operand image');};
const page=2**16;
export function link(bytes){
  const original=new WebAssembly.Module(bytes);
  check(!WebAssembly.Module.imports(original).length);
  let p=8,insert,first,last,pages,limit;
  function uint(){
    let n=0,base=1,byte;
    do{
      check(p<bytes.length&&base<=2**28);
      byte=bytes[p++];
      n+=base*(byte&127);
      base*=128;
    }while(byte&128);
    return n;
  }
  // The only permitted initializers are active segments with constant
  // offsets inside the private prefix. A start function could mutate rows.
  while(p<bytes.length){
    const start=p,id=bytes[p++],size=uint(),end=p+size;
    check(end<=bytes.length&&id!==8);
    if(id>2)insert??=start;
    if(id===5){
      check(!first&&uint()===1);
      const type=p;
      check(uint()===0);
      pages=uint();
      check(p===end&&pages>0);
      limit=bytes.subarray(type,end);
      first=start;last=end;
    }else if(id===11){
      const count=uint();
      for(let i=0;i<count;i++){
        check(uint()===0&&bytes[p++]===0x41);
        const at=uint();
        check(!(bytes[p-1]&0x40)&&bytes[p++]===0x0b);
        const n=uint();
        check(at+n<=pages*page);
        p+=n;
      }
      check(p===end);
    }
    p=end;
  }
  check(limit);
  // WASM section 2. One import, module "p", field "m", kind memory.
  const prefix=Uint8Array.of(1,1,112,1,109,2);
  const segment=Uint8Array.of(2,prefix.length+limit.length,...prefix,...limit);
  const result=new Uint8Array(bytes.length+segment.length-(last-first));
  result.set(bytes.subarray(0,insert));
  result.set(segment,insert);
  result.set(bytes.subarray(insert,first),insert+segment.length);
  result.set(bytes.subarray(last),first+segment.length);
  return {image:result,prefix:pages*page};
}

export function operandArena(prefix,prepared){
  const memory=new WebAssembly.Memory({initial:prefix/page});
  let guest;
  const api={memory,__heap_base:{value:prefix}};
  // Only these forwarding functions survive an execution lease. No
  // exported function or mutable instance of the previous owner survives.
  for(const key of ['codec','encode','encode_into','input_bytes','project','project_into',
    'project_ordered','project_ordered_into','row_bytes',...(prepared?['rank_into','rank_stride']:[])]){
    api[key]=(...args)=>guest[key](...args);
  }
  function park(){
    guest=undefined;
    new Uint8Array(memory.buffer,0,prefix).fill(0);
  }
  function activate(bytes,proof){
    check(!guest&&kappa(bytes)===proof.program&&prepared===proof.prepared);
    const {image,prefix:need}=link(bytes);
    check(need===proof.prefix&&need<=prefix&&kappa(image)===proof.image);
    const projection=new WebAssembly.Module(image);
    const instance=new WebAssembly.Instance(projection,{p:{m:memory}});
    const exports=instance.exports;
    check(exports.memory===memory&&exports.__heap_base.value===proof.heap&&proof.heap<=need);
    for(const key of Object.keys(api))check(typeof exports[key]===typeof api[key]);
    guest=exports;
  }
  return {api,park,activate,active:()=>!!guest};
}

// Boolean support of an exact subword sum. The result only licenses
// omission of an additive identity, never a producer, check or carry.
import {support,lowerSupport} from './support.mjs';
import {evaluator} from './evaluate.mjs';

export function occupied({word,width,ratio}){
  const scalar=BigInt64Array.BYTES_PER_ELEMENT*8;
  const lanes=128/scalar; // WASM SIMD128
  if(word!==scalar||!Number.isSafeInteger(width)||!Number.isSafeInteger(ratio)||
    width<=0||ratio<=0||width*ratio!==word||ratio%lanes)throw Error('Invalid SIMD domain');
  const inputs={},expressions={};
  const operators={
    pack:{args:Array(lanes).fill('cell'),result:'vector',pure:true},
    union:{args:['vector','vector'],result:'vector',pure:true},
    any:{args:['vector'],result:'support',pure:true}
  };
  const insert=(op,...args)=>{
    const id='v'+Object.keys(expressions).length;
    expressions[id]=[op,...args];
    return id;
  };
  const cells=Array.from({length:ratio},(_,i)=>'c'+i);
  for(const id of cells)inputs[id]='cell';
  let layer=[];
  for(let i=0;i<cells.length;i+=lanes)layer.push(insert('pack',...cells.slice(i,i+lanes)));
  while(layer.length>1){
    const next=[];
    for(let i=0;i<layer.length;i+=2)
      next.push(i+1===layer.length?layer[i]:insert('union',layer[i],layer[i+1]));
    layer=next;
  }
  const plan=support({inputs,operators,expressions,roots:[insert('any',layer[0])]});
  const call=op=>(...args)=>'core::arch::wasm32::'+op+'('+args.join(', ')+')';
  const {lines,outputs}=lowerSupport(plan,cells.map((_,i)=>'group['+i+']'),{
    pack:call('i'+scalar+'x'+lanes),union:call('v128_or'),any:call('v128_any_true')
  });
  const resolve=evaluator(plan,{
    pack:(...args)=>args,union:(a,b)=>a.map((w,i)=>w|b[i]),any:v=>v.some(w=>w!==0n)
  });
  return {key:plan.key,lines,active:outputs[0],resolve};
}

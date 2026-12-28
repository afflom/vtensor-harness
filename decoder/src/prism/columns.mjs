// Vector programs and their column-wise composition. A repeated vector
// contributes one view per column without redoing its normalization.
import {lower} from './transform.mjs';
import {arithmetic} from './decoders.mjs';
import {identity} from './intent.mjs';

const domains=[
  {kind:'number',semantics:'binary32 coefficient decoded from the bound codec'},
  {kind:'number',semantics:'finite binary32 activation'},
  {kind:'index',semantics:'ordered distinct row ordinals'}
];
function operation(primitive,relation,inputs,profile,attrs={}){
  return {semantics:{primitive,attrs,arithmetic:profile},relation,inputs,output:1,
    equivalences:[],requires:[profile]};
}
const codec=(format,name)=>({format,domain:0,encoding:name+' little endian'});
const port=(name,...axes)=>({name,axes,domain:0});
const positive=n=>Number.isSafeInteger(n)&&n>0;

export function columnNormalization(){
  return {specialize(contraction=arithmetic,laws=null){
    const axes=['width','columns','elements'];
    const program=lower({domains,axes,inputs:[{name:'columns',domain:1,axes:[0,1]}],
      weights:[port('scale',2)],codecs:[codec(0,'F32')],
      operators:{rms:operation('rms','pointwise',[1],laws?.rms??arithmetic,{epsilon:'epsilon'}),
        view:operation('view','reindex',[1],arithmetic),mul:operation('mul','pointwise',[1,0],arithmetic)},
      steps:[{op:'rms',args:[{input:0}]},{op:'view',args:[{step:0}],output:[2]},
        {op:'mul',args:[{step:1},{weight:0}]}]});
    return {program,axes,labels:['unit','flat','normalized'],contraction,laws};
  }};
}

export function normalizedLookup(){
  return {specialize(contraction=arithmetic,laws=null){
    const axes=['width','item','rows'];
    const program=lower({domains,axes,inputs:[{name:'value',domain:2,axes:[1]}],
      weights:[port('table',0,2),port('scale',0)],codecs:[codec(0,'F32'),codec(20,'IQ4_NL')],
      operators:{lookup:operation('lookup','reindex',[0],arithmetic),
        rms:operation('rms','pointwise',[1,0],laws?.rms??arithmetic,{epsilon:'epsilon'})},
      steps:[{op:'lookup',args:[{weight:0}],select:{indices:0,axis:2},output:[0]},
        {op:'rms',args:[{step:0},{weight:1}]}]});
    return {program,axes,labels:['embedding','normalized'],contraction,laws};
  }};
}
export function projection(){
  return {specialize(contraction=arithmetic,laws=null){
    const axes=['width','height'];
    const program=lower({domains,axes,inputs:[{name:'column',domain:1,axes:[0]}],
      weights:[port('matrix',0,1)],codecs:[codec(12,'Q4_K'),codec(0,'F32'),codec(30,'BF16')],
      operators:{dot:operation('dot','reduce',[0,1],contraction)},
      steps:[{op:'dot',args:[{weight:0},{input:0}],reduce:[0],output:[1]}]});
    return {program,axes,labels:['projected'],contraction,laws};
  }};
}

// The fastest axis is concatenated in operand order before encoding.
// Splitting the reduction would change the quantized activation packet.
export function columnMap(sources,columns,width,height){
  if(![columns,width,height,columns*height].every(positive)||!sources.length)
    throw Error('Invalid column domain');
  let base=0;
  const layout=sources.map(({size,broadcast})=>{
    if(!positive(size)||typeof broadcast!=='boolean')throw Error('Invalid source domain');
    const offset=base;
    base+=size;
    return {size,offset,stride:broadcast?0:size};
  });
  if(base!==width||!positive(columns*width))throw Error('Unbound reduction width');
  // Lower the join itself. A broadcast source has no column index.
  // The reduction is compiled separately and preserves this row order.
  const axes=['columns','joined',...layout.map((_,i)=>'part'+i)];
  const inputs=layout.map(({stride},i)=>({name:axes[i+2],domain:1,axes:stride?[i+2,0]:[i+2]}));
  const profile=identity({law:'ordered concatenation over the leading axis',domain:domains[1]});
  const relation=lower({domains,axes,inputs,weights:[],codecs:[],
    operators:{join:operation('concatenate','reindex',inputs.map(x=>x.domain),profile)},
    steps:[{op:'join',args:inputs.map((_,input)=>({input})),output:[1,0]}]});
  const {definition}=relation;
  const binding=identity({definition,layout,columns,width,height});
  const bytes=(width+columns*height)*Float32Array.BYTES_PER_ELEMENT;
  if(!positive(bytes))throw Error('Unaddressable column workspace');
  function open(capacity){
    if(!positive(capacity)||capacity<bytes)throw Error('Insufficient column workspace');
    const scratch=new Float32Array(width),output=new Float32Array(columns*height);
    let busy=false;
    return (inputs,evaluate,consume)=>{
      if(busy||inputs.length!==layout.length||layout.some(({stride,size},i)=>
        !(inputs[i] instanceof Float32Array)||inputs[i].length!==(stride?columns:1)*size))
        throw Error('Incompatible column view');
      busy=true;
      try{
        for(let column=0;column<columns;column++){
          for(const [i,{offset,size,stride}] of layout.entries()){
            const start=stride*column;
            scratch.set(inputs[i].subarray(start,start+size),offset);
          }
          const projected=evaluate(scratch);
          if(!(projected instanceof Float32Array)||projected.length!==height)
            throw Error('Incompatible column result');
          output.set(projected,height*column);
        }
        return consume(output);
      }finally{busy=false;}
    };
  }
  return Object.freeze({definition,binding,bytes,open,requirements:relation.requirements,eligible:relation.eligible});
}

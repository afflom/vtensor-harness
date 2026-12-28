// A verifier is bound to one admitted request. It can witness the syntax
// and arguments of a proposed effect. Only the harness can perform it.
import {identity} from '../prism/intent.mjs';

function accepts(validate,text){
  try{
    const value=JSON.parse(text);
    return !validate||validate(value)===true;
  }catch{return false;}
}

export function obligations({selected,choice,validate},body){
  const parallel=body.parallel_tool_calls!==false;
  const format=body.response_format;
  const sources=new Map((body.tools??[]).map(({function:f})=>[f.name,f.parameters??null]));
  const calls=new Map();
  // Do not reparse arguments when the delivery adapter and the physical
  // sequence present the same proposal. Different requests own their proofs.
  let proof;
  function resolve(reason,items,text){
    if(reason==='length')return {scope:'incomplete'};
    if(!items.length){
      if(reason==='tool_calls'||choice==='required')throw Error('Missing required function call');
      if(!validate)return {scope:'delivery'};
      const scope=format.type;
      return {scope,contract:identity(format),verify:()=>{
        if(proof?.text===text&&proof.reason===reason)return true;
        if(reason!=='stop'||!accepts(validate,text))return false;
        proof={reason,text};
        return true;
      }};
    }
    const witness=items.map(({id,name,args})=>[id,name,args,sources.get(name)??null]);
    return {scope:'function_arguments',contract:identity({parallel,choice,witness}),verify:()=>{
      if(!parallel&&items.length>1)return false;
      if(reason!=='tool_calls'&&reason!=='stop')return false;
      if(proof?.items?.length===items.length&&items.every(({id,name,args},i)=>{
        const old=proof.items[i];
        return old.id===id&&old.name===name&&old.args===args;
      }))return true;
      const seen=new Set();
      for(const {id,name,args} of items){
        if(!id||seen.has(id)||!selected.has(name)||!accepts(selected.get(name),args))return false;
        seen.add(id);
      }
      proof={items:items.map(item=>({...item}))};
      return true;
    }};
  }
  return {
    scope:'delivery',collect:Boolean(validate),
    observe(data){
      for(const [position,call] of (data?.tool_calls??[]).entries()){
        const key=call.index??position;
        if(!Number.isSafeInteger(key)||key<0)throw Error('Invalid call index');
        const {name,arguments:args}=call.function??{};
        const previous=calls.get(key);
        if(!previous){
          if(typeof call.id!=='string'||!call.id||!selected.has(name))throw Error('Unbound function call');
          calls.set(key,{id:call.id,name,args:''});
        }else if((call.id&&call.id!==previous.id)||(name&&name!==previous.name))throw Error('Changed call');
        if(args!=null){
          if(typeof args!=='string')throw Error('Invalid arguments');
          calls.get(key).args+=args;
        }
      }
    },
    resolve:(reason,text)=>resolve(reason,[...calls.values()],text),
    confirm(reason,items,text){
      const {verify}=resolve(reason,items,text);
      if(verify&&!verify())throw Error('Unfulfilled output contract');
    }
  };
}

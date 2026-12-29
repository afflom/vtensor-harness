import {identity} from './intent.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';

export const requestOwner=(model,headers={})=>identity({model,bearer:headers.authorization??null,
  project:headers['openai-project']??null,organization:headers['openai-organization']??null});

// A logical operand is separate from its encoding. In particular, schema
// member order can affect a chat template even when two validators agree.
// Intern only exact wire representations in the same authority domain.
// The index has no ownership over either the bytes or the causal heads.
export function conversations(weights) {
  const index=new Map(),encoder=new TextEncoder(),references=new WeakMap();
  const release=new FinalizationRegistry(({key,ref})=>{
    if(index.get(key)===ref)index.delete(key);
  });
  function intern(key,make){
    const hit=index.get(key)?.deref();
    if(hit)return hit;
    const value=Object.freeze(make());
    const ref=new WeakRef(value);
    index.set(key,ref);
    release.register(value,{key,ref});
    return value;
  }
  const local=requestOwner(weights);
  const dictionaries=new WeakMap();
  return (body,owner=local,resident)=>{
    const started=performance.now();
    if(!owner||(body.messages!==undefined&&!Array.isArray(body.messages)))throw Error('Missing conversation authority or input');
    const admitted=resident?.owner===owner?dictionaries.get(resident):undefined;
    const dictionary=new Map();
    let reused=0,prepared=0,hashed=0;
    function borrow(op){
      dictionary.set(op.encoded,op);
      reused+=op.length;
      return op;
    }
    function operand(value){
      if(Object.isFrozen(value)&&references.has(value)){
        const hit=references.get(value);
        if(hit.owner===owner)return borrow(hit.op);
      }
      const encoded=JSON.stringify(value);
      // The dictionary is owned only by this live graph. An exact string
      // match under the same authority discharges the byte-level proof.
      const known=dictionary.get(encoded)??admitted?.get(encoded);
      if(known)return borrow(known);
      const bytes=encoder.encode(encoded);
      hashed+=bytes.length;
      const key=identity({owner,encoding:kappa(bytes)});
      let fresh=false;
      const op=intern(key,()=>{
        fresh=true;
        return {key,encoded,length:bytes.length};
      });
      if(op.encoded!==encoded)throw Error('Inconsistent operand address');
      dictionary.set(encoded,op);
      if(fresh)prepared+=bytes.length;
      else reused+=bytes.length;
      // Only a known immutable object can bypass a second serialization.
      // Do not freeze or retain references into a caller's mutable input.
      if(Object.isFrozen(value)&&value!==null&&typeof value==='object'&&
          Object.values(value).every(v=>v===null||typeof v!=='object'))
        references.set(value,{owner,op});
      return op;
    }
    // Count protocol operands independently from numerically reused tokens.
    // A shared schema can be useful even when a preceding message changed.
    const segments={};
    function segment(kind,value){
      const before=reused;
      const op=operand(value);
      const part=segments[kind]??={bytes:0,shared:0};
      part.bytes+=op.length;
      part.shared+=reused-before;
      return op;
    }
    const tools=body.tools?.map(t=>segment('tools',t))??[];
    const messages=body.messages?.map(m=>segment(
      m.role==='system'||m.role==='developer'?'instructions':'history',m))??[];
    const template=identity({owner,weights,tools:tools.map(x=>x.key),
      options:body.chat_template_kwargs??null,choice:body.tool_choice??null,
      parallel:body.parallel_tool_calls??null,effort:body.reasoning_effort??null});
    let head=intern(template,()=>({key:template,depth:0}));
    const ancestry=[];
    for(const message of messages){
      const parent=head;
      const key=identity({parent:parent.key,message:message.key});
      head=intern(key,()=>({key,parent,message,depth:parent.depth+1}));
      ancestry.push(head);
    }
    const {messages:input,tools:definitions,...controls}=body;
    // Named request controls commute at the protocol boundary. Preserve the
    // exact order inside every value (templates, schemas, sampler programs).
    const named=Object.keys(controls).sort().map(key=>[key,controls[key]]);
    const demand=identity({head:head.key,controls:JSON.stringify(named),
      messages:input!==undefined,tools:definitions===undefined?'absent':definitions===null?'null':'array'});
    let common=0;
    const sameTemplate=resident?.template===template;
    if(sameTemplate)while(common<ancestry.length&&ancestry[common].key===resident.ancestor(common+1))common++;
    for(const part of Object.values(segments))Object.freeze(part);
    const context=Object.freeze({owner,template,head,demand,prepared,reused,hashed,
      common,sameTemplate,segments:Object.freeze(segments),
      resolutionMicros:Math.ceil((performance.now()-started)*1000),
      tools:Object.freeze(tools),messages:Object.freeze(messages),
      ancestor:length=>ancestry[length-1]?.key});
    dictionaries.set(context,dictionary);
    return context;
  };
}

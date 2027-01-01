import {identity} from '../../src/prism/intent.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import {readiness} from '../../bare-metal/context/system/rows.mjs';
import {symbol} from '../../bare-metal/context/system/relations.mjs';
import {compile} from './compile.mjs';

// Binding resolves the actual operand, numerical representation, authority
// and physical lease for a particular instantiation of the admitted plans.
export function decoderReads({plans,relations},{execution,modelKappa},bind){
  if(!isLabel(6,modelKappa)||identity(relations)!==identity(execution.relations))
    throw Error('Changed decoder relations');
  const spec=execution.readiness;
  const needs=readiness(spec,plans,relations);
  const cursors=new Map(),reads=[],coordinates=[];
  for(const plan of Object.values(plans)){
    const nodes=new Map(plan.plan.map(n=>[n.key,n]));
    for(const source of plan.ports)for(const use of source.uses){
      const role=symbol(source.role),node=nodes.get(use.key);
      const index=cursors.get(role)??0;
      const predicates=needs.get(role)[index];
      cursors.set(role,index+1);
      const {invocation,...binding}=bind(plan,source,node);
      if(!isLabel(6,invocation))throw Error('Unbound invocation');
      const consumer=identity({modelKappa,definition:plan.definition,invocation,node:node.key});
      // The same source can occupy multiple ordered slots.
      for(const [port,key] of node.sources.entries())if(key===source.key){
        const requires=[...spec.atActivation,...predicates].map(predicate=>{
          const key=identity({consumer,port,predicate});
          coordinates.push({consumer,port,predicate,key});
          return key;
        });
        reads.push({...binding,consumer,port,requires,access:spec.view.access});
      }
    }
  }
  return {...compile(reads),coordinates};
}

// Disclosure permits immutable preparation only. A numerical consumer
// still needs its own ordered selection, verified leaf and physical lease.
import {support,lowerSupport} from './support.mjs';
export function relation(){
  return support({
    inputs:{source:'claim',authorized:'claim',related:'claim',successor:'claim',unissued:'claim'},
    operators:{both:{args:['claim','claim'],result:'claim',pure:true}},
    expressions:{
      grant:['both','source','authorized'],edge:['both','related','successor'],
      available:['both','grant','unissued'],prepare:['both','available','edge']
    },roots:['prepare']
  });
}
export function predicate(){
  const {lines,outputs:[result]}=lowerSupport(relation(),
    ['source','authorized','related','successor','unissued'],{both:(a,b)=>a+'&&'+b});
  return '(source,authorized,related,successor,unissued)=>{'+lines.join('')+'return '+result+';}';
}

// A file name alone establishes no authority. The live reader owns the
// name binding, its indexed spans and the coordinate-to-source relation.
import {support,lowerSupport} from './support.mjs';

export function scope(){
  return support({
    inputs:{current:'fact',indexed:'fact',contained:'fact',unique:'fact'},
    operators:{both:{args:['fact','fact'],result:'fact',pure:true}},
    expressions:{owns:['both','current','indexed'],span:['both','contained','unique'],
      admissible:['both','owns','span']},roots:['admissible']
  });
}
export function compileScope(){
  const {lines,outputs:[result]}=lowerSupport(scope(),['current','indexed','contained','unique'],
    {both:(a,b)=>a+'&&'+b});
  return '(current,indexed,contained,unique)=>{'+lines.join('')+'return '+result+';}';
}

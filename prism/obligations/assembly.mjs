// Partition independent, unverified placement spans over the actual proof
// dispatches. Neither distance in bytes nor elapsed time is a source count.
import {support,lowerSupport} from './support.mjs';

export function assembly(){
  const graph=support({
    inputs:{done:'issued',jobs:'jobs',spans:'spans'},
    operators:{area:{args:['issued','spans'],result:'pairs',pure:true},
      prefix:{args:['pairs','jobs'],result:'spans',pure:true}},
    expressions:{covered:['area','done','spans'],limit:['prefix','covered','jobs']},
    roots:['limit']
  });
  const {lines,outputs}=lowerSupport(graph,['done','jobs','spans'],{
    area:(a,b)=>a+' * '+b,prefix:(a,b)=>'Math.floor('+a+' / '+b+')'});
  return {key:graph.key,cut:'(done,jobs,spans)=>{'+lines.join('')+'return '+outputs[0]+';}'};
}

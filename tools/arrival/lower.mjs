// The transport owner is the only participant that can identify which
// outstanding jobs already carry a proof obligation. Admission to a lane
// is distinct from successful completion and never authorizes publication.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {replace,prelude as bundle} from '../ready/lower.mjs';
import {lowerTransport,fields as inherited} from '../joins/lower.mjs';
import {relations} from '../joins/relations.mjs';

export const extra={
  'vtensor.proof.delegated_jobs':'delegatedJobs',
  'vtensor.proof.residual_jobs':'residualJobs',
  'vtensor.route.settle_us':'settleMicros',
  'vtensor.route.prepared_edges':'preparedEdges',
  'vtensor.route.prepared_us':'preparedMicros',
  'vtensor.route.gathers':'arrivalGathers'
};
export const fields={...inherited,...extra};

// Reuse the exact closed projection transform without changing any sealed
// predecessor. Expose its esbuild pass before the final bundle operation.
const parent=new URL('../joins/lower.mjs?arrival',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==parent.href)return r;
  const source=replace(Buffer.from(r.source).toString(),'return original(format,{',
    'return ((_,pass)=>pass)(format,{');
  return {...r,source};
}});
const pass=(await import(parent).finally(()=>hook.deregister())).prelude();

export function transportSource(){
  let code=lowerTransport(readFileSync('tools/ready/transport.mjs','utf8'),relations());
  const edit=(a,b)=>{code=replace(code,a,b);};
  edit('const stats={','const stats={'+Object.values(extra).map(k=>k+':0,').join(''));
  edit('let generation,started;', 'let generation,started,joined;');
  edit('issued.set(key,{relative,stride,promise,sibling});',
    'issued.set(key,{relative,stride,promise,sibling,proving:!!inflight});');
  edit('if(result.verified){',`if(job.proving!==!!result.verified)throw Error('Incomplete delegated verification');
    if(result.verified){`);
  // match checked the generation and every coordinate before this point.
  // A withdrawn generation has already drained and contributes no jobs.
  edit('return {extend,match,consume,withdraw,stats,',`function residual(spans){
    let count=0;
    for(const [key,span] of spans){
      if(issued.get(key)?.proving){
        if(span.proof)throw Error('Duplicate verification owner');
        stats.delegatedJobs++;
      }else if(!span.proof)count++;
    }
    stats.residualJobs+=count;
    return count;
  }
  return {extend,match,consume,withdraw,residual,stats,`);
  // The edge starts at advance issue and closes when the next descriptor
  // is acquired. Consecutive samples cannot overlap. The read and proof
  // counters are nested observations and stay out of this elapsed clock.
  edit('stats.transportLeadMicros+=','joined=started;stats.transportLeadMicros+=');
  edit('costs.abandon();','joined=undefined;costs.abandon();');
  edit('costs.join(source,offsets,stride);',`if(joined!==undefined){
      if(issued.size)throw Error('Incomplete transport barrier');
      stats.preparedMicros+=Math.round((performance.now()-joined)*1000);
      stats.preparedEdges++;
      joined=undefined;
    }
    costs.join(source,offsets,stride);`);
  return code;
}
export function lowerInput(name,text){
  text=pass.lower(name,text);
  if(name!=='gather.mjs')return text;
  text=replace(text,'team.batch(keys.reduce((n,k)=>n+Number(!spans.get(k).proof),0))',
    'team.batch(ahead.residual(spans))');
  return replace(text,'ahead.stats.transportWaitMicros+=',`ahead.stats.arrivalGathers++;
  ahead.stats.settleMicros+=Math.round((performance.now()-lastRead)*1000);
  ahead.stats.transportWaitMicros+=`);
}
export function prelude(format){
  return bundle(format,{
    modules(b){
      b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:transportSource(),loader:'js'}));
    },
    lower:lowerInput
  });
}

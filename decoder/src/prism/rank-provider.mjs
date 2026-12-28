// One price book per admitted guest. Prices never cross an executable,
// packet geometry or numerical law. An observation measures one complete
// interval, including all calls needed to serve its output grant.
import {demandHistory} from './demand.mjs';
import {lifetime,displacement} from './lifetime.mjs';

export function rankProvider(pool,mapping){
  const history=demandHistory(),prices=new Map();
  const stats={direct:0,published:0,reads:0,probes:0,declined:0,
    directMicros:0,publishMicros:0,readMicros:0,placementMicros:0,
    growthDeclined:0,growthMicros:0,liveBytes:0,claimedBytes:0,releasedBytes:0,sourceBytesReleased:0};
  let restored=0;
  const elapsed=t=>(performance.now()-t)*1000;
  function observe(resource,ids){
    history.advance(resource,ids);
    return ordinal=>history.summary(resource,ordinal);
  }
  function execute({basis,rankStride,stride,length,batch,item,forecast,issue,replace}){
    const shape=basis+'/'+length+'/'+batch;
    let price=prices.get(shape);
    if(!price){
      price={direct:0,publish:0,read:0};
      prices.set(shape,price);
    }
    function run(kind,raw,rank,verify=false,placement=0){
      const begin=performance.now();
      issue(raw,rank,verify);
      const micros=elapsed(begin);
      stats[kind+'Micros']+=micros;
      // Timer resolution is provider-specific. A zero duration supplies
      // no evidence that a nonempty operation can execute for free.
      if(micros>0){
        const total=micros+placement;
        const n=++price[kind];
        const field=kind+'Mean';
        const mean=price[field]??0;
        price[field]=mean+(total-mean)/n;
      }
      return micros;
    }
    item.offer.forecast=forecast;
    if(item.ranked){
      run('read',0,item.at);
      ++stats.reads;
      return;
    }
    const direct=()=>{run('direct',item.at,0);++stats.direct;};
    if(!forecast?.visits||!price.direct)return direct();
    const probe=!price.publish||!price.read;
    const gain=probe?undefined:lifetime(price.directMean,price.directMean,forecast.visits)-
      lifetime(price.publishMean,price.readMean,forecast.visits);
    if(!probe&&gain<=0)return direct();
    const bytes=rankStride*length;
    const before=performance.now();
    const {poolLiveBytes,poolCapacityBytes,poolRetiredBytes}=pool.stats();
    const extra=Math.max(0,bytes-length*stride);
    const pressure=poolRetiredBytes?restored/poolRetiredBytes:0;
    let expansion;
    const ptr=pool.purchase(bytes,(victims,end)=>{
      if(probe&&victims.length)return false;
      const cost=displacement(victims,extra,pressure,1);
      if(!cost||poolLiveBytes+bytes-cost.bytes>poolCapacityBytes)return false;
      expansion=mapping.growthPrice(end);
      if(expansion===null||expansion>0&&(probe||expansion+cost.micros>=gain)){
        ++stats.growthDeclined;
        return false;
      }
      return probe||gain>cost.micros;
    },Float32Array.BYTES_PER_ELEMENT);
    if(ptr===undefined){
      stats.placementMicros+=elapsed(before);
      ++stats.declined;
      return direct();
    }
    let held,installed=false;
    const discard=()=>{
      pool.vacate(ptr);
      stats.liveBytes-=bytes;
      stats.releasedBytes+=bytes;
    };
    try{
      const growAt=performance.now();
      mapping.extend(ptr+bytes);
      const growth=expansion?elapsed(growAt):0;
      stats.growthMicros+=growth;
      held=pool.claim(bytes,()=>({restore:item.micros,write:0}),()=>{
        discard();
        if(installed)item.remove();
      },ptr,true);
      stats.claimedBytes+=bytes;
      stats.liveBytes+=bytes;
      const planning=elapsed(before)-growth;
      stats.placementMicros+=planning;
      if(probe){
        // Calibrate only on observed demand, with both spans charged.
        // A numerical disagreement aborts before publication.
        ++stats.probes;
        direct();
        run('publish',item.at,ptr,true,planning);
        run('read',0,ptr,true);
        return;
      }
      run('publish',item.at,ptr,false,planning);
      held.forecast=forecast;
      replace(held,ptr,bytes);
      installed=true;
      stats.sourceBytesReleased+=item.bytes;
      ++stats.published;
    }finally{
      if(!installed){
        if(held){pool.unpin(held);pool.release(held);discard();}
        else pool.vacate(ptr);
      }
    }
  }
  return {observe,execute,reset:()=>history.reset(),
    restored(micros){restored+=micros;},stats:()=>({...stats})};
}

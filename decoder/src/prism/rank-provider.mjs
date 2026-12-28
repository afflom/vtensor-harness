// One price book per admitted guest. Prices never cross an executable,
// packet geometry or numerical law. An observation measures one complete
// interval, including all calls needed to serve its output grant.
import {executionPrices} from './execution-prices.mjs';
import {demandHistory} from './demand.mjs';
import {lifetime,displacement} from './lifetime.mjs';

export function rankProvider(pool,mapping){
  const history=demandHistory(),books=new Map();
  let prices=new Map(),epoch=0;
  function bind(program){
    if(!books.has(program))books.set(program,new Map());
    prices=books.get(program);
    ++epoch;
  }
  const stats={startupMicros:0,observedMicros:0,verificationMicros:0,reprobes:0,
    delayed:0,inheritedReads:0,inheritedBytes:0,opportunityMicros:0,calibrationMicros:0,
    direct:0,published:0,reads:0,probes:0,declined:0,
    directMicros:0,publishMicros:0,readMicros:0,placementMicros:0,
    growthDeclined:0,marginDeclined:0,expansions:0,growthMicros:0,liveBytes:0,claimedBytes:0,releasedBytes:0,sourceBytesReleased:0};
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
      price=executionPrices();
      prices.set(shape,price);
    }
    function run(kind,raw,rank,verify=false,placement=0){
      const begin=performance.now();
      const verification=issue(raw,rank,verify)??0;
      const micros=Math.max(0,elapsed(begin)-verification);
      stats.verificationMicros+=verification;
      stats[kind+'Micros']+=micros;
      if(micros>0){
        stats[price[kind].estimate===undefined?'startupMicros':'observedMicros']+=micros;
        price[kind].add(micros+placement);
      }
      return micros;
    }
    item.offer.forecast=forecast;
    if(forecast?.gap>1)++stats.delayed;
    if(item.ranked){
      if(item.epoch!==epoch){++stats.inheritedReads;stats.inheritedBytes+=item.physical;}
      run('read',0,item.at);
      if(price===item.buyer)price.reused();
      ++stats.reads;
      return;
    }
    const direct=()=>{
      const cost=run('direct',item.at,0);
      if(forecast?.visits)price.charge(cost);
      ++stats.direct;
    };
    if(!forecast?.visits||!price.direct.estimate)return direct();
    const first=price.publish.estimate,repeat=price.read.estimate,raw=price.direct.estimate;
    const gain=first&&repeat?lifetime(raw,raw,forecast.visits)-
      lifetime(first,repeat,forecast.visits):undefined;
    const probe=gain===undefined||gain<=0;
    if(probe&&!price.due)return direct();
    const bytes=rankStride*length;
    const before=performance.now();
    const {poolLiveBytes,poolCapacityBytes,poolRetiredBytes}=pool.stats();
    const extra=Math.max(0,bytes-length*stride);
    const pressure=poolRetiredBytes?restored/poolRetiredBytes:0;
    let expansion;
    const ptr=pool.purchase(bytes,(victims,end)=>{
      if(probe&&victims.length)return false;
      // Temporary calibration releases its entire grant synchronously.
      // It cannot create pressure debt beyond the current invocation.
      const cost=displacement(victims,probe?0:extra,pressure,1);
      if(!cost||poolLiveBytes+bytes-cost.bytes>poolCapacityBytes)return false;
      stats.opportunityMicros+=cost.micros;
      expansion=mapping.growthPrice(end);
      if(expansion===null||expansion>0&&(probe||expansion+cost.micros>=gain)){
        ++stats.growthDeclined;
        return false;
      }
      if(expansion>0&&price.margin<=expansion+cost.micros){
        ++stats.growthDeclined;
        ++stats.marginDeclined;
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
      mapping.extend(ptr+bytes,true);
      if(expansion)++stats.expansions;
      const growth=expansion?elapsed(growAt):0;
      stats.growthMicros+=growth;
      // Regaining the computation after eviction requires transport
      // and at most the cheaper of direct execution or republication
      // beyond the read we would have paid even without eviction.
      held=pool.claim(bytes,()=>{
        const current=prices.get(shape);
        const a=current?.direct.estimate,b=current?.publish.estimate,c=current?.read.estimate;
        const lost=a&&b&&c?Math.max(0,Math.min(a,b)-c):0;
        return {restore:item.micros+Math.ceil(lost),write:0};
      },()=>{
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
        if(price.cost!==undefined)++stats.reprobes;
        ++stats.probes;
        direct();
        const start=performance.now();
        run('publish',item.at,ptr,true,planning);
        run('read',0,ptr,true);
        const calibration=elapsed(start)+planning;
        stats.calibrationMicros+=calibration;
        price.probe(calibration);
        return;
      }
      run('publish',item.at,ptr,false,planning);
      price.converted(growth);
      item.buyer=price;
      held.forecast=forecast;
      item.epoch=epoch;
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
  return {bind,observe,execute,reset:()=>history.reset(),
    restored(micros){restored+=micros;},stats:()=>({...stats})};
}

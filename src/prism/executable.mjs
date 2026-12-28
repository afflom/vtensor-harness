// One executable alternative of an immutable address. GGML writes disjoint
// rows during the selected contraction. A new activation can borrow the
// result only after both the worker join and the complete-row witness.
import {demandHistory} from './demand.mjs';
const word=Uint32Array.BYTES_PER_ELEMENT;
export function executionViews(pool,resize) {
  const history=demandHistory();
  const costs={rankOffers:0,rankPublishes:0,rankIncomplete:0,rankHits:0,rankSourceBytesAvoided:0,
    rankClaimBytes:0,rankReleaseBytes:0,rankReads:0,rankPlanningMicros:0};
  // A restored proof measures the actual transport and installation debt
  // of an earlier retirement. First-use authentication is not repeated.
  let installed=0,returnedMicros=0,returnedBytes=0;
  let priced=0,declined=0,displaced=0;

  function observe(group,index,route,slots){
    if(index!==0)return;
    const selected=[];
    let total=0;
    for(let i=0;i<route.length;i++)if(route[i]){total+=route[i];selected.push(i);}
    if(total===slots && selected.length===slots)history.advance(group,selected);
    else history.cut(group);
  }
  function plan(p,layout,i,forecast,heap,stride){
    const {rankBytes,format,rows,width,prices}=layout;
    const basis=[format,width,rows,rankBytes].join('/');
    if(p.basis!==undefined && p.basis!==basis)throw Error('Incompatible executable geometry');
    p.basis=basis;
    const distance=p.at===undefined?null:installed-p.at;
    if(distance===null && p.offer.restored){
      returnedMicros+=p.offer.measure().restore;
      returnedBytes+=stride;
    }
    p.at=installed;
    p.offer.forecast=forecast;
    if(p.sealed){
      costs.rankHits++;
      costs.rankReads+=rankBytes-word;
      costs.rankSourceBytesAvoided+=stride;
      return [0,p.ptr];
    }
    // Equivalent positions may alias a payload. Exactly one writer and
    // any number of readers may share the current encoded representation.
    if(p.pending || forecast?.p==null)return [p.ptr,0];
    const [encoded,publish,borrow]=prices.slice(i*3,i*3+3);
    if(![encoded,publish,borrow].every(x=>Number.isFinite(x)&&x>0))return [p.ptr,0];
    const saving=encoded-borrow;
    if(saving<=0)return [p.ptr,0];
    const {poolCapacityBytes:capacity,poolRetiredBytes}=pool.stats();
    const source=p.offer.measure().restore;
    // GGML reports a full expert's work in worker milliseconds. Estimate
    // elapsed microseconds on the observed row team, with indivisible rows.
    const workers=layout.workers;
    if(!Number.isSafeInteger(workers)||workers<1)throw Error('Unknown contraction team');
    const lane=1000*Math.ceil(rows/workers)/rows;
    const savings=lane*(encoded-publish+forecast.visits*saving);
    costs.rankOffers++;
    if(savings<=0)return [p.ptr,0];
    const extra=Math.max(0,rankBytes-stride);
    const pressure=poolRetiredBytes===0?0:returnedMicros/poolRetiredBytes;
    const exposure=distance===null?0:Math.min(1,distance/capacity);
    const ptr=pool.purchase(rankBytes,victims=>{
      let charge=0,bytes=0;
      for(const victim of victims){
        const f=victim.forecast;
        bytes+=victim.bytes;
        charge+=f?.current && f.p!=null ?
          victim.measure().restore*f.p : pressure*victim.bytes;
      }
      // A displaced dependency and a byte occupied by the same lease are
      // overlapping estimates. Count only uncovered growth a second time.
      charge+=Math.max(0,extra-bytes)*pressure*exposure;
      ++priced;
      if(charge>=savings){++declined;return false;}
      displaced+=bytes;
      return true;
    },word);
    if(ptr===undefined)return [p.ptr,0];
    if(ptr%word || !ptr || ptr+rankBytes>heap().byteLength) {
      pool.vacate(ptr);
      throw Error('Unaligned executable extent');
    }
    const witness=()=>new Uint32Array(heap().buffer,heap().byteOffset+ptr,1);
    Atomics.store(witness(),0,0);
    const old=p.offer,raw=p.ptr;
    const offer=pool.claim(rankBytes,()=>({restore:source,write:0}),()=>{
      p.remove();
      costs.rankReleaseBytes+=rankBytes;
      pool.vacate(ptr);
    },ptr,true);
    costs.rankClaimBytes+=rankBytes;
    offer.forecast=forecast;
    offer.restored=old.restored || old.block.seen;
    p.pending=true;
    pool.afterRead(()=>{
      p.pending=false;
      if(Atomics.load(witness(),0)!==rows){
        pool.unpin(offer);pool.release(offer);pool.vacate(ptr);
        costs.rankReleaseBytes+=rankBytes;
        costs.rankIncomplete++;
        return;
      }
      pool.unpin(old);pool.release(old);pool.vacate(raw);
      p.ptr=ptr;p.offer=offer;p.sealed=true;
      resize(rankBytes-stride);
      installed+=extra;
      costs.rankPublishes++;
    });
    return [raw,ptr];
  }
  return {
    install(n){installed+=n;},
    bind(view,route,ranks,selected,offsets,heap,base,stride,dest){
      const operand=view?.operand;
      if(operand && (!ranks || operand.format!==ranks.format || operand.width!==ranks.width ||
        operand.rows!==ranks.rows || operand.units!==view.group.units))
        throw Error('Unbound contraction geometry');
      if(!ranks)return;
      const before=performance.now();
      const {slots,rankBytes,rows,prices}=ranks;
      if(!view || !route || ![slots,rows,rankBytes].every(n=>Number.isSafeInteger(n)&&n>0) ||
        rankBytes<=word||rankBytes%word || prices.length!==offsets.length*3 ||
        slots<offsets.length || dest+slots*2*word>heap().byteLength)throw Error('Invalid executable disclosure');
      observe(view.group,view.index,route,slots);
      const addresses=offsets.map((offset,i)=>plan(selected.get(offset).physical,ranks,i,
        history.summary(view.group,(offset-base)/stride),heap,stride));
      const h=heap();
      const refs=new Uint32Array(h.buffer,h.byteOffset+dest,slots*2);
      for(const [i,[raw,rank]] of addresses.entries()){
        refs[i]=raw;refs[slots+i]=rank;
      }
      costs.rankPlanningMicros+=Math.ceil((performance.now()-before)*1000);
    },
    stats:()=>({...costs,...history.stats(),rankRestoredMicros:returnedMicros,
      rankRestoredBytes:returnedBytes,rankPriced:priced,rankDeclined:declined,rankDisplacedBytes:displaced})
  };
}

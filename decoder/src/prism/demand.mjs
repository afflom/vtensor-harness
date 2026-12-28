// Next-selection evidence belongs to physical scheduling only. A stream
// denotes one disclosed operation family. Its siblings consume the *same*
// prediction without being counted as subsequent observations.
function record() { return {n:0,yes:0}; }
function observe(r,hit) { ++r.n; if(hit)++r.yes; }
function loss({n,yes}) {
  const no=n-yes;
  return (yes?yes*Math.log(n/yes):0)+(no?no*Math.log(n/no):0);
}
function node() { return {all:record(),stop:record(),more:record()}; }
function update(root,length,hit) {
  let r=root;
  for (;;) {
    const longer=length>1;
    observe(r.all,hit);
    observe(longer?r.more:r.stop,hit);
    // A split adds one Bernoulli parameter. Charge its description
    // length using BIC. Keep the pooled counts even when a split closes.
    const gain=loss(r.all)-loss(r.stop)-loss(r.more);
    if (!r.stop.n || !r.more.n || 2*gain<=Math.log(r.all.n)) {
      r.tail=undefined;
      return;
    }
    if (!r.tail) {
      // The new question begins here. Older pooled observations cannot
      // tell us which finer state produced an earlier transition.
      r.tail=node();
      return;
    }
    if (!longer) return;
    --length;
    r=r.tail;
  }
}
// Expected remaining consecutive consumers under the admitted run states.
// Sum survival probabilities through the split states, then solve the
// pooled tail as a geometric series. Without a witnessed failure the
// tail is censored. Only credit its next measured transition.
function prediction(root,length) {
  let r=root, visits=0, survival=1, p=null;
  while(r.tail) {
    if(length===1) {
      const q=r.stop.yes/r.stop.n;
      p??=q;
      survival*=q;
      visits+=survival;
    } else --length;
    if(!r.tail.tail)break;
    r=r.tail;
  }
  const tail=r.tail?r.more:r.all;
  if(tail.n){
    const q=tail.yes/tail.n;
    p??=q;
    visits+=survival*(tail.yes===tail.n?q:tail.yes/(tail.n-tail.yes));
  }
  return {p,visits};
}
export function demandHistory() {
  const root=node(),streams=new Map(),returns=new Map();
  let scored=0,pooledError=0,adaptiveError=0;
  return {
    // An aggregate prompt discloses multiplicities but no temporal order.
    // Neither it nor a sequence boundary is a negative example.
    cut(stream){
      for(const prior of streams.get(stream)?.values()??[])prior.current=false;
      streams.delete(stream);
      const state=returns.get(stream);
      if(state){state.closed=true;state.keys.clear();returns.delete(stream);}
    },
    reset(){for(const stream of streams.keys())this.cut(stream);},
    advance(stream,selection) {
      const current=new Set(selection);
      if(current.size!==selection.length)throw Error('Duplicate route observation');
      const prior=streams.get(stream);
      if(prior) {
        // Score every forecast before observing any label from this position.
        for(const [key,old] of prior)if(old.p!==null) {
          const hit=Number(current.has(key));
          adaptiveError+=(hit-old.p)**2;
          pooledError+=(hit-old.base)**2;
          ++scored;
        }
        for(const [key,old] of prior){old.current=false;update(root,old.run,current.has(key));}
      }
      // One sufficient statistic per observed ordinal, independent of
      // sequence length. A return following a miss is disjoint from a
      // next-step hit. Charge the whole intervening distance to that
      // channel, including elapsed time in a still open gap.
      let state=returns.get(stream);
      if(!state)returns.set(stream,state={position:0,keys:new Map()});
      const position=++state.position;
      const next=new Map();
      const base=root.all.n?root.all.yes/root.all.n:null;
      for(const key of current) {
        const run=(prior?.get(key)?.run??0)+1;
        let entry=state.keys.get(key);
        if(!entry)state.keys.set(key,entry={last:position,gaps:0,distance:0});
        const gap=position-entry.last;
        if(gap>1){entry.gaps++;entry.distance+=gap;}
        entry.last=position;
        const predicted=prediction(root,run);
        // Credit only the first delayed return, discounted by its
        // observed distance, when the consecutive run ends immediately.
        const delayed=entry.gaps?entry.gaps/entry.distance:0;
        const visits=predicted.visits+(1-(predicted.p??0))*delayed;
        next.set(key,{run,...predicted,visits,base,current:true,gap,
          returnRate(){
            if(state.closed||!entry.gaps)return null;
            return entry.gaps/(entry.distance+state.position-entry.last);
          }});
      }
      streams.set(stream,next);
    },
    summary(stream,key){return streams.get(stream)?.get(key);},
    expected(stream,key){return streams.get(stream)?.get(key)?.p??null;},
    stats(){
      let depth=0;
      for(let r=root;r.tail;r=r.tail)++depth;
      return {observations:root.all.n,hits:root.all.yes,depth,scored,pooledError,adaptiveError};
    }
  };
}

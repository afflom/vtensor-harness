// Measure a whole edge, from the current numerical dispatch to publication
// of the following descriptor. Transport and proof service can overlap one
// another and the reader. None of those intervals is added to elapsed time.
// The sample has provider lifetime. It holds no route, activation or key.
export function joinCosts(stats,clock=()=>performance.now()){
  const prices=new Map();
  let pending;
  function abandon(){pending=undefined;}
  function join(source,offsets,stride){
    const edge=pending;
    pending=undefined;
    if(!edge||edge.source!==source||edge.stride!==stride||
       edge.offsets.length!==offsets.length||edge.offsets.some((v,i)=>offsets[i]!==v))return;
    const us=Math.round((clock()-edge.start)*1000);
    if(!Number.isSafeInteger(us)||us<0)throw Error('Invalid projection interval');
    const {price,method,table}=edge;
    table.set(method,price);
    price.count++;
    price.mean+=(us-price.mean)/price.count;
    stats[method+'Joins']++;
    stats[method+'Micros']+=us;
  }
  // Every plan reserves the same final placements at the same barrier.
  // Before it, only the existing transport credit and free proof lanes
  // are admissible. An unobserved duration is unknown, never zero bytes.
  function choose({source,stride,offsets,shape,lanes,proofs,start}){
    if(pending)throw Error('Unsettled projection observation');
    const methods=['read','inline'];
    if(proofs&&lanes)methods.push('prove');
    const key=[...shape,stride,offsets.length,lanes,proofs].join('/');
    let table=prices.get(key);
    if(!table)prices.set(key,table=new Map());
    // Obtain missing prices on actual demands. No operation is duplicated.
    let method=methods.find(m=>!table.has(m));
    if(!method){
      method=methods.reduce((a,b)=>table.get(a).mean<=table.get(b).mean?a:b);
      stats.pricedJoins++;
    }
    const price=table.get(method)??{mean:0,count:0};
    pending={source,stride,offsets,price,method,start,table};
    return method;
  }
  return {choose,join,abandon};
}

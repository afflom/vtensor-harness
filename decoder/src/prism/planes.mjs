import {identity} from './intent.mjs';
import {applyPlanes,planeKey} from './plane-kernel.mjs';

// The mathematical coefficient address is relative to one causal position.
// Its realization lives inside a single active frame. A table never carries
// a phase across positions, bindings with different bases, or phase laws.
export function planeDomain(primitive,attrs,config,profile){
  if(!['rotary','spectrum','poolKeys'].includes(primitive))return;
  const pooled=primitive==='poolKeys',advanced=primitive==='spectrum';
  const width=pooled?config.idx:config[attrs.width??'d'];
  const dim=pooled?config.rotary:config[attrs.dimensions??'d'];
  const theta=advanced?Math.fround(config.theta):config.theta;
  if(!advanced&&theta===0)return {identity:true};
  if(!Number.isFinite(theta)||theta<=0||!Number.isSafeInteger(dim)||!Number.isSafeInteger(width)||
    dim<=0||dim%2||width<dim)throw Error('Invalid plane geometry');
  const offset=pooled?1-config.pool:0;
  const law=advanced?profile:'ordered pow64, frequency32, angle32, cos64 and sin64, weights32';
  return {key:identity({planeKey,law,theta,dim,offset}),dim,width,theta,offset,advanced};
}

// Demand distance follows the actual schedule of this composition, even
// when the same bound layer occurs more than once.
export function planePlan(schedule){
  const next=new Map(),distances=schedule.map(()=>new Map());
  let time=0;
  for(let i=schedule.length-1;i>=0;i--){
    const {order}=schedule[i];
    for(let k=order.length-1;k>=0;k--){
      const [index,{plane}]=order[k];
      if(plane?.key){
        if(next.has(plane.key))distances[i].set(index,time-next.get(plane.key));
        next.set(plane.key,time);
      }
      time++;
    }
  }
  return distances;
}
function frequencies(data,theta,position){
  const half=data.length/2;
  for(let j=0;j<half;j++){
    const angle=Math.fround(position*Math.fround(theta**(-j/half)));
    data[j]=Math.cos(angle);
    data[j+half]=Math.sin(angle);
  }
}

// Like an activation packet, coefficients can be retired under pressure.
// The evaluator pins only while consuming, and charges the observed cost
// of creating the table, including guest transportation.
export function planeProvider(pool){
  const live=new Map();
  const totals={uses:0,builds:0,hits:0,words:0,micros:0,displaced:0};
  function release(cell){
    cell.offer.retire();
    pool.release(cell.offer);
  }
  function execute({plane,position,kernels,nextPlane},x,target){
    const y=target??new Float32Array(x.length);
    if(plane.identity){y.set(x);return y;}
    const {key,dim,width,theta,offset,advanced}=plane;
    const coordinate=position+offset;
    if(!Number.isSafeInteger(coordinate)||coordinate<0)throw Error('Invalid rotary coordinate');
    // A fused provider owns its entire phase and application kernel.
    if(advanced&&!kernels.phase)return kernels.spectrum(x,width,dim,theta,coordinate,y);
    let cell=live.get(key);
    const hit=!!cell;
    if(hit){
      if(cell.coordinate!==coordinate)throw Error('Stale phase lifetime');
      pool.touch(cell.offer);
      pool.consume(cell.offer);
      totals.hits++;
    }else{
      cell={coordinate};
      cell.offer=pool.claim(dim*Float32Array.BYTES_PER_ELEMENT,()=>({write:0,restore:cell.cost}),()=>{
        if(cell.pending)totals.displaced++;
        live.delete(key);
      });
    }
    cell.pending=false;
    let complete=false;
    try{
      if(!hit){
        const begin=performance.now();
        cell.data=new Float32Array(dim);
        if(advanced)kernels.phase(theta,coordinate,cell.data);
        else frequencies(cell.data,theta,coordinate);
        cell.cost=Math.ceil((performance.now()-begin)*1000);
        totals.micros+=cell.cost;
        totals.builds++;
        totals.words+=dim;
      }
      applyPlanes(x,width,cell.data,y);
      totals.uses++;
      complete=true;
      return y;
    }finally{
      pool.unpin(cell.offer);
      if(complete&&nextPlane!==undefined){
        live.set(key,cell);
        pool.demand(cell.offer,nextPlane);
        cell.pending=true;
      }else release(cell);
    }
  }
  return {execute,stats:()=>({...totals,live:live.size}),end(){
    for(const cell of live.values()){cell.pending=false;release(cell);}
  }};
}

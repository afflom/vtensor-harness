// Finite substitution at a cut in an indexed demand. The lookup coordinate
// is a value, not an address. Only the exact integer subgraph may cross it.
import {identity} from '../../src/prism/intent.mjs';
import {demand,residence} from './demand.mjs';

function require(ok,message){if(!ok)throw Error(message);}
const certified=new WeakMap();
const unique=xs=>new Set(xs).size===xs.length;
export function finite({axes,reduce,partition,ports,write,...extra}){
  require(!Object.keys(extra).length&&ports.length>=2&&unique(axes)&&unique(reduce),'Invalid product');
  const inputs=ports.map(({axes:shape,interval:[lo,hi],...rest},i)=>{
    require(!Object.keys(rest).length&&[lo,hi].every(Number.isSafeInteger)&&lo<=hi,'Invalid bounds');
    return ['p'+i,'integer','immutable',shape];
  });
  const intervals=ports.map(p=>p.interval);
  const graph=demand({axes,sources:inputs,instructions:{
    multiply:{inputs:inputs.map(p=>p[1]),output:'integer',law:identity({exact:'product',intervals})},
    sum:{inputs:['integer'],output:'integer',law:identity({exact:'ordered add',initial:0}),reduce:true}
  },nodes:{term:['multiply',...inputs.map(p=>p[0])],total:['sum',reduce,'term']},
  observations:[['total','integer',write]]});
  const region=residence(graph,partition.map(p=>axes.indexOf(p)));
  const {steps:[product,sum],ports:sources}=graph.manifest;
  // Moving a region-varying port through the cut is legal only when no
  // other operand varies with the eliminated coordinates.
  const moving=region.operands.filter(p=>region.partition.some(i=>p.shape.includes(i)));
  require(moving.length===1,'No unique substitute');
  const [{slot}]=moving;
  const [lo,hi]=intervals[slot];
  const retained=product.axes.filter(i=>!region.partition.includes(i));
  require(retained.every(i=>sources.some(p=>p.slot!==slot&&p.axes.includes(i))),'Unbound retained axis');
  const domain=BigInt(hi)-BigInt(lo)+1n;
  require(domain<=BigInt(Number.MAX_SAFE_INTEGER),'Unrepresentable extent');
  const plan={graph,region,intervals,cut:{slot,retained,values:Number(domain),origin:lo,
    reduce:sum.bound,release:graph.manifest.release[sum.step]}};
  const result={key:identity(plan),...plan};
  certified.set(result,result.key);
  return result;
}

// Verify every intermediate, including prefixes that cancel in the final
// sum. BigInt arithmetic in the compiler is independent of target width.
export function ranges(plan,extents,bits){
  const {key,...body}=plan;
  require(certified.has(plan)&&certified.get(plan)===key&&identity(body)===key&&Number.isSafeInteger(bits)&&bits>0,'Invalid finite evidence');
  const limit=1n<<BigInt(bits-1);
  function span(points){
    const a=points.reduce((x,y)=>x<y?x:y),b=points.reduce((x,y)=>x>y?x:y);
    require(a>=-limit&&b<limit,'Integer realization would overflow');
    return [a,b];
  }
  const stages=[];
  let interval=[1n,1n];
  for(const pair of plan.intervals){
    const input=span(pair.map(BigInt));
    interval=span(interval.flatMap(x=>input.map(y=>x*y)));
    stages.push(interval.map(String));
  }
  for(const i of plan.cut.reduce){
    const count=extents[i];
    require(Number.isSafeInteger(count)&&count>0,'Unbound reduction extent');
    interval=span([0n,...interval.map(x=>x*BigInt(count))]);
    stages.push(interval.map(String));
  }
  return {bits,stages};
}

// Both loop nests come from the same term. The backend supplies primitive
// access, scalar arithmetic, a tabulator and an ordered fold. The outside
// caller fixes coordinates already in scope (e.g. activation and unit).
export function lowerFinite(plan,outer,bind){
  const {key,...body}=plan;
  require(certified.has(plan)&&certified.get(plan)===key&&identity(body)===key,'Changed finite demand');
  const {retained,slot,reduce,origin,values}=plan.cut;
  const {ports,steps:[term]}=plan.graph.manifest;
  require(unique(outer)&&outer.every(i=>retained.includes(i)&&!reduce.includes(i)),'Invalid lexical scope');
  const shape=retained.filter(i=>!outer.includes(i));
  require(shape.length===reduce.length&&reduce.every(i=>shape.includes(i)),'Unbound coordinate');
  function nest(indices,wrap,leaf,env=new Map()){
    if(!indices.length)return leaf(env);
    const [axis,...rest]=indices;
    return wrap(axis,v=>nest(rest,wrap,leaf,new Map([...env,[axis,v]])));
  }
  const lexical=new Set([...outer,...plan.region.partition]);
  function address(s,env){
    const axes=ports[s].axes;
    require(axes.every(i=>env.has(i)||lexical.has(i)),'Unbound source coordinate');
    return [axes.filter(i=>env.has(i)).map(i=>env.get(i)),axes.filter(i=>lexical.has(i))];
  }
  const build=nest(shape,bind.tabulate,env=>bind.domain(values,origin,m=>
    term.args.map(({slot:s})=>s===slot?m:bind.input(s,...address(s,env)))
      .reduce(bind.multiply)));
  const evaluate=nest(reduce,bind.fold,env=>bind.lookup(shape.map(i=>env.get(i)),
    bind.index(slot,...address(slot,env),origin)));
  return {shape,build,evaluate};
}

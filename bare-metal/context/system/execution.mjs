// One instantiated row program for every coefficient realization. The
// partition, recurrence, lexical scratch, visibility and receipt dimensions
// are projections of the same finite indexed demand.
import assert from 'node:assert/strict';
import {family,schedule,bindDemand,residence,realize} from './traversal.mjs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {identity}=await import(pathToFileURL(resolve(process.env.HARNESS||'../..','src/prism/intent.mjs')));
export const adapter='src/projection.rs',unit='.local/system/execution.rs';

export function definition(x){
  const spec=x.contractions;
  const graph=family(spec);
  const {ports,steps,roots}=graph.manifest;
  const state=ports.find(p=>p.mode==='state');
  const seed=ports.find(p=>p.mode==='seed');
  assert.deepEqual(state.axes,seed.axes);
  const coefficient=ports.find(p=>p.type==='bytes');
  const packet=ports.find(p=>p.type==='packet');
  const split=state.axes.filter(a=>!packet.axes.includes(a));
  const plan=residence(graph,split);
  const [carry]=plan.carriers;
  assert.equal(plan.carriers.length,1);
  assert.deepEqual(coefficient.axes,[...split,...carry.ordered]);
  assert.deepEqual(packet.axes,[...carry.private,...carry.ordered]);
  assert.deepEqual(state.axes,[...carry.private,...split]);
  assert.deepEqual(roots[0].write,state.axes);
  assert.equal(roots.length,1);
  for(const group of [split,carry.private,carry.ordered])assert.equal(group.length,1);
  assert.deepEqual(steps[carry.update].args[1],{slot:state.slot});
  assert.deepEqual(steps[carry.settle].args[0],{slot:seed.slot});
  const access=x.readiness.view.access;
  assert.equal(access,'immutable');
  // The caller supplies a fresh lexical lease per invocation. These
  // addresses identify binding functions, never cross-request values.
  const views=bindDemand(graph,graph.key,slot=>({
    operand:identity({slot,axes:ports[slot].axes}),
    representation:identity({type:ports[slot].type}),
    authority:identity({slot,access,scope:'borrow'}),
    lease:identity({slot,scope:'invocation'})
  }),({slot})=>[identity({shape:ports[slot].axes})]);
  const partition=x.equivalence.substitutions.observation.domain.partition;
  assert.deepEqual(partition,['completeRows','increasing','joined']);
  const {packed}=schedule(spec);
  // Lower the verified lexical structure while it is still bound to the
  // compiled graph. Persist the resulting closed region for independent
  // replay. All backends consume the same fork, join and drain edges.
  const region=realize(plan,{
    lend:(slot,axes,body)=>({borrow:slot,axes,body,release:slot}),
    parallel:(axes,states,body,publish)=>({fork:axes,states,body,join:axes,publish}),
    evaluate:()=>graph.manifest.schedule,
    publish:products=>products
  });
  return {plan,partition,region,inline:packed.map(v=>v.width),kernel:views.key,
    graph:graph.manifest,relations:views.manifest.equations};
}

export function instantiate(kappa,x,evidence,prior,current){
  const domain=definition(x);
  return {domain,evidence,adapter,prior,current,unit,projection:kappa(Buffer.from(lower(domain)))};
}

// Typed physical ABI. RowPlan executes the ordered subgraph. The outer
// support owns the single transport, inner state and terminal barrier.
export function lower({plan,graph,region}){
  const {partition:[row],carriers:[carry],products:[sink],operands}=plan;
  const [channel]=carry.private,[ordered]=carry.ordered;
  const [weight,input]=operands;
  const sizes=new Map([[row,'w.rows'],[channel,'inputs.len()'],[ordered,'units']]);
  const volume=(axes,map=sizes)=>axes.map(a=>{
    assert(map.has(a),'unresolved physical axis');return map.get(a);
  }).reduce((a,b)=>'('+a+').checked_mul('+b+').unwrap()');
  const [producer,consumer]=graph.schedule;
  assert.deepEqual(producer.axes,[row,ordered,channel]);
  assert.deepEqual(consumer.axes,[row,channel]);
  assert.deepEqual(weight.shape,[row,ordered]);
  assert.deepEqual(input.shape,[channel,ordered]);
  assert.deepEqual(sink.shape,[channel,row]);
  const window=new Map(sizes).set(row,'bound');
  const issued=volume(producer.axes,new Map(sizes).set(ordered,'receipt_units'));
  const prepared=volume(weight.shape,new Map(sizes).set(ordered,'receipt_units'));
  const visits=volume(weight.shape);
  const workers=volume(plan.partition,window);
  const columns=volume(sink.shape.filter(i=>!plan.partition.includes(i)));
  const dynamic=volume(carry.private);

  const stride=volume(weight.shape.filter(i=>!plan.partition.includes(i)));
  // Lexical placement is shared with other backends. Only the calls
  // implementing a borrow, worker assignment or delivery are host-specific.
  const abi={
    lend(slot,axes,body){
      const source=graph.ports[slot];
      if(source.type==='packet'){
        assert.deepEqual(axes,[]);
        return [
          "let plan=packed::RowPlan::bind(inputs,units);",
          // Finite borrowed variants live in registers. Dynamic carries span
          // only the coordinates still free inside a single worker assignment.
          "let width=plan.workspace();",
          "assert!(width==0||width=="+dynamic+");",
          "let (bound,offset)=match delivery {",
          "Delivery::Columns=>(w.rows,true),",
          "Delivery::Reduce(n,_)=>{assert_eq!("+columns+",1);assert!(n>0&&n<=w.rows);(n,false)}",
          "};",
          "let chunk=("+workers+").checked_mul(stride).unwrap();",
          "let amount=team::width().min("+workers+").checked_mul(width).unwrap();",
          "let output:Vec<Vec<UnsafeCell<f32>>>=(0.."+columns+").map(|_|(0.."+workers+").map(|_|UnsafeCell::new(0.)).collect()).collect();",
          "let scratch:Vec<_>=(0..amount).map(|_|UnsafeCell::new(C::Sum::default())).collect();",
          "let state=scratch.as_slice();",
          "let assignment=Assignment{output:&output,state,width};",
          "let mut next=0;let mut cost=0;",
          ...body
        ];
      }
      assert.equal(source.type,'bytes');
      assert.deepEqual(axes,plan.partition);
      return [
          "self.db.rows(w.disk,w.off,stride,w.rows,self.through,|strip|{",
          "assert_eq!(strip.len()%stride,0);",
          "for part in strip.chunks(chunk){",
          "let rows=part.len()/stride;",
          "assert!(rows<=w.rows-next);",
          "let first=if offset{next}else{0};",
        ...body,
          "next+=rows;",
          "}",
          "});",
          "assert_eq!(next,w.rows);",
      ];
    },
    parallel(axes,states,compute,deliver){
      assert.deepEqual(axes,plan.partition);
      assert.deepEqual(states,[carry]);
      return [
          "let start=ticks();",
          "team::run(rows,|lane,range|{",
          "unsafe{assignment.with_lane(lane,|sums|{",
          "for i in range {",
        ...compute,
          "}",
          "});}",
          "});",
          "cost+=ticks()-start;",
        ...deliver
      ];
    },
    evaluate(){
      return [
          "plan.execute::<C>(&part[i*stride..][..stride],sums,|j,x|assignment.write(j,first+i,x));",
      ];
    },
    publish(products){
      assert.deepEqual(products,[sink]);
      return [
          "if let Delivery::Reduce(_,consume)=&mut delivery {",
          "let values=unsafe{core::slice::from_raw_parts(output[0].as_ptr().cast::<f32>(),rows)};",
          "consume(next,values);",
          "}",
      ];
    }
  };
  function emit(node){
    if(Object.hasOwn(node,'borrow')){
      assert.equal(node.release,node.borrow);
      return abi.lend(node.borrow,node.axes,emit(node.body));
    }
    assert.deepEqual(node.body,graph.schedule);
    assert.deepEqual(node.join,node.fork);
    return abi.parallel(node.fork,node.states,abi.evaluate(),abi.publish(node.publish));
  }
  const execution=emit(region);
  return [
    "impl Projection<'_> {",
    "pub fn consume<C:packed::Coefficients>(self,inputs:&[&[C::Input]],mut delivery:Delivery<'_>)->Vec<V>",
    "where C::Sum:Send,C::Input:Sync {",
    "let w=self.weight;",
    "assert_eq!(self.consumers,"+columns+");",
    "assert_eq!(w.n%C::LANES,0);",
    "let units=w.n/C::LANES;",
    "let stride=("+stride+").checked_mul(C::BYTES).unwrap();",
    "assert_eq!(stride,w.stride);",
    ...execution,
    "let receipt_units=if C::LANES==1{1}else{units};",
    "let count="+volume(sink.shape)+";",
    "let blocks="+issued+";",
    "let r=&mut self.db.receipt;",
    "if C::GRID_GROUPS!=0{",
    "let groups=("+visits+").checked_mul(C::GRID_GROUPS).unwrap();",
    "if "+columns+"==1{r.direct_groups+=groups;}else{r.shared_groups+=groups;}",
    "}",
    "r.prepared+="+prepared+";",
    "r.blocks+=blocks;r.stream+=cost;",
    "let record=r.formats.entry(w.fmt).or_default();",
    "record.0+=count;record.1+=blocks;record.2+=cost;",
    "drop(scratch);",
    "output.into_iter().map(recover).collect()",
    "}}",""
  ].join('\n');
}

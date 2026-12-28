// Compile an indexed expression to ordered row passes. Scalar values are
// evaluated outside their consumer loops. All lowered expressions use the
// same precision and left-to-right fold semantics on each host.
import model from '../prism/harness-model.json' with {type:'json'};
import {expressions,rowContracts} from '../src/prism/row-functions.mjs';
import {writeFileSync} from 'node:fs';
const exponential=model.facets.desiredState.execution.rowProgram.exponential;
const requireThat=ok=>{if(!ok)throw Error('Invalid indexed row expression');};
const binary={add32:'+',mul32:'*',div32:'/',sub32:'-',div64:'/'};
const widths={sum32:'f32',sum64:'f64',max32:'f32'};
const constant=(value,type='f32')=>({value,type,lane:false,children:[]});

export function lowerRow(term,{ports,result,masked=false}){
  const nodes=new Map(),steps=[],used=new Set();
  function visit(t){
    if(typeof t==='number'){
      requireThat(t===1);
      return constant('1.0_f32');
    }
    if(typeof t==='string'){
      requireThat(Object.hasOwn(ports,t));
      used.add(t);
      const {value,type,lane}=ports[t];
      return {value,type,lane,children:[],port:t};
    }
    requireThat(Array.isArray(t)&&typeof t[0]==='string');
    const key=JSON.stringify(t);
    if(nodes.has(key))return nodes.get(key);
    const [op,...args]=t;
    let node;
    if(Object.hasOwn(widths,op)){
      requireThat(args.length===1);
      const arg=visit(args[0]);
      requireThat(arg.lane&&arg.type==='f32');
      node=constant('r'+steps.length,widths[op]);
      steps.push({node,arg,op});
    }else{
      let children,type='f32',emit;
      const unary=(expected='f32')=>{
        requireThat(args.length===1);
        children=[visit(args[0])];
        requireThat(children[0].type===expected);
      };
      if(op==='Verdant.NaturalExponential.evaluate/f32'){
        requireThat(args.length===2&&args[0]===exponential);
        children=[visit(args[1])];
        requireThat(children[0].type==='f32');
        emit=a=>(masked?'masked_weight':'super::exponential')+'('+a+')?';
      }else if(op==='div32'&&args.length===2&&args[0]===1&&Array.isArray(args[1])&&
          args[1][0]==='sqrt32'&&args[1].length===2){
        children=[visit(args[1][1])];
        requireThat(children[0].type==='f32');
        emit=a=>'super::inverse_root('+a+')?';
      }else if(op==='neg'){unary();emit=a=>'(-'+a+')';}
      else if(op==='cast64'){unary('usize');type='f64';emit=a=>'('+a+' as f64)';}
      else if(op==='cast32'){unary('f64');emit=a=>'('+a+' as f32)';}
      else if(op==='reciprocal64'){unary('f64');type='f64';emit=a=>'(1.0_f64 / '+a+')';}
      else{
        requireThat(Object.hasOwn(binary,op)&&args.length===2);
        type=op==='div64'?'f64':'f32';
        children=args.map(visit);
        requireThat(children.every(x=>x.type===type));
        emit=(x,y)=>'('+x+' '+binary[op]+' '+y+')';
      }
      node={type,children,emit,lane:children.some(x=>x.lane)};
      if(!node.lane){
        const value=constant('r'+steps.length,type);
        steps.push({node:value,arg:node});
        node=value;
      }
    }
    nodes.set(key,node);
    return node;
  }
  const out=visit(term);
  requireThat(out.type==='f32'&&out.lane===(result==='row')&&['row','scalar'].includes(result));
  requireThat(Object.keys(ports).every(k=>used.has(k)));
  let retained;
  const emit=node=>node===retained?'row[i]':node.emit?node.emit(...node.children.map(emit)):node.value;
  // An already evaluated lane may take the input's physical place if all
  // future reads of that input go through this exact subexpression.
  const reads=(node,except)=>node!==except&&(node.port==='x'||node.children.some(c=>reads(c,except)));
  const includes=(node,part)=>node===part||node.children.some(c=>includes(c,part));
  const code=[];
  for(const [index,{node,arg,op}] of steps.entries()){
    const target=node.value;
    if(!op){code.push('let '+target+' = '+emit(arg)+';');continue;}
    const remaining=[...steps.slice(index+1).map(s=>s.arg),out];
    const save=!retained&&result==='row'&&arg.emit&&reads(arg)&&remaining.some(c=>includes(c,arg))&&
      remaining.every(c=>!reads(c,arg));
    const max=op==='max32';
    const init=max?'f32::NEG_INFINITY':'0.0_'+node.type;
    const update=max?target+' = '+target+'.max(v);':target+' += '+(node.type==='f64'?'f64::from(v)':'v')+';';
    code.push('let mut '+target+' = '+init+';',
      'for i in 0..extent {','let v = '+emit(arg)+';',
      ...(max?['if v.is_nan() || v == f32::INFINITY { return None; }']:[]),
      update,...(save?['row[i] = v;']:[]),'}');
    if(max)code.push('if !'+target+'.is_finite() { return None; }');
    if(save)retained=arg;
  }
  if(result==='row')code.push('for i in 0..extent { row[i] = '+emit(out)+'; }');
  else code.push('let value = '+emit(out)+';','if !value.is_finite() { return None; }','*target = value;');
  return {source:code.join('\n'),folds:steps.filter(s=>s.op).map(s=>s.op),retained:!!retained};
}

const lane=value=>({value,lane:true,type:'f32'});
const scalar=(value,type='f32')=>({value,lane:false,type});
const x=lane('row[i]');
export const layouts={
  rms:{ports:{x,extent:scalar('extent','usize'),epsilon:scalar('epsilon')},result:'row'},
  sigmoid:{ports:{x},result:'row'},
  softmax:{ports:{x},result:'row',masked:true},
  hyper:{ports:{x:lane('x[i * stride + j]'),gate:lane('gate[i * stride + j]'),scale:scalar('scale')},result:'scalar'}
};

export function deriveRows(programs=expressions){
  const contracts=rowContracts(programs);
  const plan=Object.fromEntries(Object.entries(layouts).map(([name,layout])=>[name,lowerRow(programs[name],layout)]));
  // Negative infinity is the mask. It can also arise by centering two
  // finite scores. NaturalExponential on this boundary has exact weight 0.
  const source=`#![allow(unused_parens)]
pub fn normalize(x: &mut [f32], extent: usize, epsilon: f32) -> Option<()> {
    if x.is_empty() || extent == 0 || x.len() % extent != 0 || epsilon < 0. { return None; }
    for row in x.chunks_exact_mut(extent) {
        ${plan.rms.source}
    }
    Some(())
}
pub fn gate(row: &mut [f32]) -> Option<()> {
    let extent = row.len();
    ${plan.sigmoid.source}
    Some(())
}
pub fn mix(x: &[f32], gate: &[f32], scale: f32, y: &mut [f32]) -> Option<()> {
    let stride = y.len();
    if stride == 0 || x.is_empty() || x.len() != gate.len() || x.len() % stride != 0 { return None; }
    let extent = x.len() / stride;
    for (j, target) in y.iter_mut().enumerate() {
        ${plan.hyper.source}
    }
    Some(())
}
pub fn probabilities(x: &mut [f32], extent: usize) -> Option<()> {
    if extent == 0 || x.len() % extent != 0 { return None; }
    for row in x.chunks_exact_mut(extent) {
        ${plan.softmax.source}
    }
    Some(())
}
fn masked_weight(score:f32) -> Option<f32> {
    if score == f32::NEG_INFINITY { Some(0.) } else { super::exponential(score) }
}
`;
  return {contracts,plan,source};
}
if(import.meta.main)writeFileSync(process.argv[2],deriveRows().source);

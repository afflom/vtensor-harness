// Re-open the existing traced demand without changing its definition or
// the module used to replay older releases. Only expose the typed graph.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {lower as strip} from '../strip/lower.mjs';
import {loan} from '../../prism/obligations/loan.mjs';
import {derive,dispatch,reference,evidence} from '../linear-use/lower.mjs';
import {replace} from '../ready/lower.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};

async function expose(){
  const url=new URL('../column-domain/domain.mjs?loan',import.meta.url);
  const hook=registerHooks({load(file,ctx,next){
    const result=next(file,ctx);
    if(file!==url.href)return result;
    const text=Buffer.from(result.source).toString();
    return {...result,source:replace(text,'return {program:graph.key','return {graph,difference,program:graph.key')};
  }});
  try{return (await import(url)).derive;}finally{hook.deregister();}
}
const graphOf=await expose();
function prepare(source,order){
  const value=source.match(/groups: (\[\(v128, v128, v128\); SUMS\])/)[1];
  let out=replace(source,'pub struct Compact {',"pub struct Compact<'local> {");
  out=replace(out,'groups: '+value,"groups: &'local "+value);
  out=replace(out,"impl Compact {","impl Compact<'_> {");
  const [header]=out.match(/pub fn read<const HIGH: bool>[^]*?let block = Encoded::<HIGH>::read\(raw\)\?;/g);
  out=replace(out,header,"pub fn lend<const HIGH: bool>(block: Encoded<'_, HIGH>, visit: impl FnOnce(&Compact<'_>)) {");
  out=replace(out,'Some(Self {','visit(&Compact {');
  const [map,body]=out.match(/let groups = core::array::from_fn\(\|g\| (\{[^]*?\n        \})\);/);
  assert(!/\b(continue|return|break|unsafe)\b|\?/.test(body));
  // Instantiate only the producer's finite support. A Rust array
  // literal requires every slot to be initialized, without a temporary
  // array move or a prefill. Keep the consuming group loop intact.
  const cells=order.map(g=>replace(body,'block.group(g)','block.group('+g+')'));
  const initialize='let groups = &['+cells.join(', ')+'];';
  out=replace(out,map,initialize);
  return out;
}

// Specialize the existing visit by enclosing the column loop in the
// producer's lexical lifetime. Rust enforces that no borrowed field escapes.
// Keep the original checked read and all numeric bodies, including finish.
function scope(input){
  const [visit]=input.match(/unsafe fn visit<[^]*?\n\}/g);
  const encoded="rows::packed::Encoded<'block,HIGH>";
  let scoped=replace(visit,'fn visit<','fn scoped<');
  scoped=replace(scoped,', W, const WIDTH',', const HIGH: bool, const WIDTH');
  scoped=replace(scoped,'Option<W>','Option<'+encoded+'>');
  scoped=replace(scoped,'&W,',"&rows::simd::Compact<'_>,");
  const [loop]=scoped.match(/            for \(sum, &input\)[^]*?\n            \}/g);
  scoped=replace(scoped,loop,'            rows::simd::Compact::lend(weight, |weight| {\n'+
    replace(loop,'&weight','weight')+'\n            });');
  let out=replace(input,visit,visit+'\n'+scoped);
  const normal='visit::<_, _, { $span }>';
  out=replace(out,normal,'($walk)');
  out=replace(out,'($span:expr, $name:ident','($walk:expr, $name:ident');
  const grid='rows::simd::Compact::read::<$high>';
  let changed=0;
  out=out.replace(/program!\(([^,]+),[^]*?\n *\);/g,(body,width)=>{
    const shared=body.includes(grid);
    if(shared){
      changed++;
      body=replace(body,grid,'rows::packed::Encoded::<$high>::read');
    }
    const fn=shared?'scoped::<_, $high, { '+width+' }>':normal.replace('$span',width);
    return replace(body,'program!('+width+',','program!('+fn+',');
  });
  assert.equal(changed,1);
  return out;
}
export function lower(emission,actual=projection,rows){
  assert.deepEqual(actual,projection);
  const {laws,relation}=actual.plan;
  const {graph,difference,...inherited}=graphOf(laws,emission);
  assert.deepEqual(inherited,relation);
  const {workers,reads:[read],carriers:[carry]}=relation.scope;
  const lifetime=loan(graph,workers,read.step,difference);
  assert.deepEqual(lifetime.view.uses,[{step:carry.update,over:read.sharedOver}]);
  assert.deepEqual(lifetime.view.axes,read.shape);
  const {target,proof:p}=derive(emission);
  assert.deepEqual(evidence(p),actual.linear);
  const baseline=dispatch(reference(),p.predicate);
  const original=rows??baseline;
  if(rows!==undefined)assert.equal(identity(rows),actual.rows);
  const {proof:coordinates}=strip();
  assert.equal(coordinates.graph,p.integer);
  assert.deepEqual(coordinates.order,Array.from({length:p.groups},(_,i)=>i));
  const simd=prepare(target,coordinates.order),result=scope(original);
  const view=text=>text.slice(text.indexOf('unsafe fn visit<'),text.indexOf('// The embedding provider grants'));
  assert.equal(view(result),view(scope(baseline)));
  return {simd,rows:result,proof:{lifetime,order:coordinates.order,prior:identity(actual),admission:p.admission,integer:p.integer,
    groups:p.groups,lanes:p.lanes,unit:p.decision,before:identity(target),after:identity(simd),
    borrow:identity(view(result))}};
}
if(import.meta.main){
  const [root,out]=process.argv.slice(2);
  const read=file=>readFileSync(file,'utf8');
  const code=join(root,'activations/src');
  const file=join(code,'lib.rs'),block=join(code,'simd.rs');
  const {simd,rows,proof}=lower(JSON.parse(read(join(out,'emission.json'))),
    JSON.parse(read(join(root,'projection.json'))),read(file));
  assert.equal(identity(read(block)),proof.before);
  writeFileSync(file,rows);
  writeFileSync(block,simd);
  console.log(JSON.stringify({...proof,rows:identity(rows)},null,2));
}

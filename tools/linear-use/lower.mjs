// Deforest a finite map followed by a zip and ordered fold. The two
// numerical bodies are taken verbatim from the admitted SIMD source.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {bindLifecycle} from '../../src/prism/execution.mjs';
import {linear} from '../../prism/obligations/linear.mjs';
import {lowerSupport} from '../../prism/obligations/support.mjs';
import {replace} from '../ready/lower.mjs';
import {lower as finite} from '../scaled/lower.mjs';
import {compile,specialize} from '../column-domain/lower.mjs';
import projection from '../../prism/price-scope/projection.json' with {type:'json'};
import admission from '../../prism/capabilities.json' with {type:'json'};
import emission from '../../prism/price-scope/emission.json' with {type:'json'};

const read=p=>readFileSync(p,'utf8');
const packed=read(new URL('../packed-simd.rs',import.meta.url));
export function derive({v,w}=emission,source=packed){
  const {guest}=bindLifecycle({...admission,validation:v,wasm:w});
  const plan=compile({v,w});
  assert.deepEqual(plan,projection.plan);
  const mask=xs=>xs.reduce((m,i)=>m|1<<i,0);
  const {program,independent}=linear(plan.relation.scope,(xs,ys)=>{
    const residual=guest.kappa_eval(mask(xs),mask(ys));
    return xs.filter(i=>residual&(1<<i));
  });
  const {proof:p}=finite(source);
  assert.equal(independent.length,1);
  assert.deepEqual(p.application.shape,p.coefficient[0].axes);
  assert.deepEqual(p.coefficient[1].axes,p.application.shape.slice(0,1));
  const {lines,outputs}=lowerSupport(program,['columns.len()'],{
    unit:x=>x+' == 1',both:(a,b)=>a+' && '+b
  });
  const observation=lowerSupport(program,['count'],{
    unit:x=>x+' == 1',both:(a,b)=>a+' && '+b
  });
  const [producer]=source.match(/let groups = core::array::from_fn\(\|g\| \{[^]*?\n        \}\);/g);
  const group=producer.slice(producer.indexOf('{'),-2);
  const [consumer]=source.match(/pub fn term\([^]*?\n    \}/g);
  const [iteration,pattern,inputs]=consumer.match(/for \(&(.+), x\) in self.groups.iter\(\).zip\((.+)\) \{/);
  // Encoded::read is still called before the first group. A temporary
  // exists for the duration of its only use, without a block-wide array.
  const body=replace(consumer,iteration,'for (g,x) in '+inputs+'.iter().enumerate() {\n'+
    '            let block = self;\n            let '+pattern+' = '+group+';');
  const target=source+'\nimpl<const HIGH: bool> Encoded<\'_, HIGH> {\n'+
    '    #[inline(always)]\n    '+body+'\n}\n';
  const proof={source:identity(source),target:identity(target),admission:w.blake3,
    decision:program.key,independent,grid:p.grid,integer:p.key,bounds:p.bounds,
    groups:p.groups,lanes:p.lanes,producer:identity(group),consumer:identity(consumer),
    predicate:{lines,outputs}};
  return {target,proof,observation};
}

export function dispatch(input,predicate){
  // Make the input lifetime explicit so the prepared view may borrow
  // encoded bytes from its caller for the duration of this visit.
  let text=replace(input,'unsafe fn visit<A:',"unsafe fn visit<'block, A:");
  const head=text.slice(text.indexOf("unsafe fn visit<'block"),text.indexOf('macro_rules! program'));
  assert(head.includes('let weight = prepare(block)'));
  text=replace(text,head,replace(replace(head,'blocks: &[u8]',"blocks: &'block [u8]"),
    'prepare: impl Fn(&[u8])','prepare: impl Fn(&\'block [u8])'));
  text=replace(text,'$apply:expr, $finish:expr)', '$apply:expr, $finish:expr $(, $borrow:expr, $consume:expr)?)');
  const [call]=text.match(/            visit::<_, _, \{ \$span \}>\([^]*?\n            \);/g);
  const single=call.replace('$span','1').replace('$prepare','$borrow').replace('$apply','$consume');
  const {lines,outputs:[choice]}=predicate;
  text=replace(text,call,'            $(\n            '+lines.join('\n            ')+
    '\n            if '+choice+' {\n'+single+'\n                return;\n            }\n            )?\n'+call);
  const [family]=text.match(/macro_rules! compact \{[^]*?\n\}/g);
  const [operation]=family.match(/\|sum: &mut f32, weight: &rows::simd::Compact,[^]*?\n            \}/g);
  const finish='|sum| rows::Grid::$kind.normalize(sum)';
  assert(family.includes('rows::simd::Compact::read::<$high>'));
  return replace(text,family,replace(family,finish,finish+',\n            rows::packed::Encoded::<$high>::read,\n            '+
    replace(operation,'rows::simd::Compact',"rows::packed::Encoded<'_, $high>")));
}
// Recreate the complete changed span from tracked inputs. The remaining
// program is sealed by the predecessor and checked on the build host.
const surface=text=>{
  const begin=text.indexOf('unsafe fn visit<'),end=text.indexOf('// The embedding provider grants',begin);
  assert(begin>=0&&end>begin);
  return text.slice(begin,end);
};
export function reference(){
  const base=read(new URL('../../pages/activations/src/lib.rs',import.meta.url));
  const delta=read(new URL('../browser-fold.patch',import.meta.url));
  const [compact]=delta.match(/^\+macro_rules! compact [^]*?^\+\n/gm);
  const end='// The embedding provider grants';
  return specialize(replace(base,end,compact.replace(/^\+/gm,'')+end),projection.plan.placement.width);
}
export function evidence(proof,src=reference()){
  const input=surface(src),output=surface(dispatch(src,proof.predicate));
  return {...proof,predecessor:projection.rows,read:identity(input),write:identity(output)};
}
if(import.meta.main){
  const root=process.argv[2],dir=join(root,'activations/src');
  const file=join(dir,'lib.rs'),simd=join(dir,'simd.rs');
  const src=read(file);
  assert.equal(identity(src),projection.rows);
  assert.deepEqual(JSON.parse(read(join(root,'projection.json'))),projection);
  const {target,proof}=derive(JSON.parse(read(join(root,'../results/emission.json'))),read(simd));
  const rows=dispatch(src,proof.predicate);
  const linear=evidence(proof,src);
  assert.deepEqual(linear,evidence(proof));
  const result={...projection,rows:identity(rows),linear};
  writeFileSync(file,rows);
  writeFileSync(simd,target);
  writeFileSync(join(root,'projection.json'),JSON.stringify(result,null,2)+'\n');
}

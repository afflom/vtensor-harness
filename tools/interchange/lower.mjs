// Interchange two independent loops in the sealed IQ3 consumer. The
// producer, dot, horizontal reduction, float fold and finish come verbatim
// from the admitted expressions. No host-specific arithmetic is introduced.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {interchange} from '../../prism/obligations/interchange.mjs';
import {lower as ownership} from '../loan/lower.mjs';
import {replace} from '../ready/lower.mjs';
import {coordinates} from '../interleave/lower.mjs';
import {derive,dispatch,reference,evidence} from '../linear-use/lower.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};

const unique=(s,pattern)=>{
  const matches=Array.from(s.matchAll(pattern));
  assert.equal(matches.length,1,String(pattern));
  return matches[0];
};

export function schedule(emission){
  const {target,proof}=derive(emission);
  assert.deepEqual(evidence(proof),projection.linear);
  const parent=ownership(emission).proof;
  const [,types]=unique(target,/groups: \[\(([^)]+)\); SUMS\]/g);
  const fields=types.split(', ');
  assert(fields.every(t=>t==='v128'));
  const totals=Array.from(target.slice(target.lastIndexOf('impl<const HIGH:')).matchAll(/let mut total = (i32x4_splat\(0\));/g));
  assert.equal(totals.length,1);
  const [[,init]]=totals;
  const layout={vector:coordinates().bytes,coefficient:fields.length,carry:totals.length};
  const region=interchange(parent,proof,layout);
  const prices=projection.plan.placement.heights.map((_,i)=>region.price(i+1));
  const capacity=prices.filter(p=>p.stream).length;
  assert(capacity>1&&prices.every((p,i)=>p.stream===(i<capacity)));
  const plan={program:region.key,layout,capacity,group:region.group,partial:region.partial,
    lowering:region.lower,prices,predecessor:identity(projection)};
  return {target,proof,parent,init,plan};
}

function fuse(target,{init,plan}){
  const body=target.slice(target.lastIndexOf('impl<const HIGH:'));
  const [,header]=unique(body,/(impl<const HIGH:[^\n]+\n)/g);
  const [,inputs,producer,consume,finish]=unique(body,
    /for \(g,x\) in ([^\n]+)\.iter\(\)\.enumerate\(\) \{\n([^]*?)(            let \(l, h\)[^]*?)\n        \}\n([^]*?)\n    \}\n\}/g);
  assert(!/\b(input|scale|total|x)\b/.test(producer));
  assert(!/\b(self|block|scale|g)\b/.test(consume));
  assert(!/\b(input|block|x)\b/.test(finish));
  const [,codes]=unique(body,/input: (&\[i8; LANES\])/g);
  const reduce=replace(finish,'        (self.scale','        *sum += (self.scale');
  const declaration=replace(codes,'&',"&'a ");
  const method=header+`    #[inline(always)]
    pub fn across<'a>(&self, sums: &mut [f32], column: impl Fn(usize) -> (f32, `+declaration+`)) {
        let mut storage = [`+init+`; `+plan.capacity+`];
        let totals = &mut storage[..sums.len()];
        for g in 0..SUMS {
`+producer+`            for (j, slot) in totals.iter_mut().enumerate() {
                let (_, input) = column(j);
                let x = &`+inputs+`[g];
                let mut total = *slot;
`+consume+`
                *slot = total;
            }
        }
        for (j, (sum, &total)) in sums.iter_mut().zip(totals.iter()).enumerate() {
            let (scale, _) = column(j);
`+reduce+`;
        }
    }
}
`;
  return target+'\n'+method;
}

function specialize(source,plan){
  const [visit]=unique(source,/unsafe fn visit<[^]*?\n\}/g);
  const [loop]=unique(visit,/            for \(sum, &input\)[^]*?\n            \}/g);
  const joint=replace(replace(replace(visit,'fn visit<','fn across<'),
    'Fn(&mut A, &W, *const u8, usize)','Fn(&mut [A], &W, &[*const u8], usize)'),
    loop,'            apply(sums, &weight, inputs, i);');
  let out=replace(source,visit,visit+'\n'+joint);
  const [call]=unique(out,/            visit::<_, _, \{ 1 \}>\([^]*?\n            \);/g);
  const [op,kind,access,args]=unique(out,
    /\|sum: &mut f32, weight: (&rows::packed::Encoded<[^>]+>), input, i\| \{\n\s*(let x = [^;]+;)\n\s*\*sum \+= weight.term\(([^)]+)\);\n\s*\}/g);
  const application='|sums: &mut [f32], weight: '+kind+', inputs: &[*const u8], i| {\n'+
    '                weight.across(sums, |j| { let input=inputs[j]; '+access+' ('+args+') });\n            }';
  out=replace(out,'$consume:expr)','$consume:expr, $joint:expr)');
  out=replace(out,op,op+',\n            '+application);
  const shared=call.replace('visit::<','across::<').replace('{ 1 }','{ '+plan.capacity+' }').replace('$consume','$joint');
  const {lines,outputs:[when]}=plan.lowering;
  const end=call+'\n                return;\n            }';
  return replace(out,end,end+'\n            '+lines.join('\n            ')+
    '\n            if '+when+' {\n'+shared+'\n                return;\n            }');
}

export function lower(emission,actual=projection,source){
  assert.deepEqual(actual,projection);
  if(source!==undefined)assert.equal(identity(source),projection.rows);
  const spec=schedule(emission);
  const {parent,plan,target}=spec;
  const base=dispatch(reference(),spec.proof.predicate);
  const rows=specialize(source??base,plan),simd=fuse(target,spec);
  const surface=s=>s.slice(s.indexOf('unsafe fn visit<'),s.indexOf('// The embedding provider grants'));
  assert.equal(surface(rows),surface(specialize(base,plan)));
  return {rows,simd,proof:{...parent,plan,before:identity(target),after:identity(simd),
    borrow:identity(surface(rows))}};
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

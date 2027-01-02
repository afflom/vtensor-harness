// Lower the closed producer and fold at their existing scopes. The
// numerical expressions come from the admitted implementation verbatim.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {orderedZip,bindZip} from '../../prism/obligations/zip.mjs';
import {replace} from '../ready/lower.mjs';
import {derive,evidence} from '../linear-use/lower.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};
const read=file=>readFileSync(file,'utf8');

export function lower(emission){
  const {target:source,proof:p}=derive(emission);
  assert.deepEqual(evidence(p),projection.linear);
  const graph=orderedZip(p.groups);
  const [field,tuple]=source.match(/groups: \[(\([^)]+\)); SUMS\],/);
  const [map,block]=source.match(/let groups = core::array::from_fn\(\|g\| (\{[^]*?\n        \})\);/);
  const [loop,pattern,xs,body]=source.match(/for \(&(.+), x\) in self\.groups\.iter\(\)\.zip\((.+)\) \{([^]*?)\n        \}\n        let value/);
  assert.equal(identity(block),p.producer);
  assert.equal(xs,'input.as_chunks::<COEFFICIENTS>().0');
  const code=bindZip(graph,{
    operand:'block',seed:'total',activation:xs,
    prepare:(src,i)=>'{ let block = &'+src+'; let g = '+i+'usize; '+block+' }',
    slot:i=>'self.groups.'+i,
    select:(src,i)=>'&'+src+'['+i+']',
    step:(carry,group,input)=>'{ let mut total = '+carry+'; let '+pattern+' = '+group+
      '; let x = '+input+';'+body+'\n            total }'
  });
  const {prepare,reduce}=code;
  const lines=(seq,end)=>[...seq.lines,end].join('\n        ');
  let target=replace(source,field,'groups: ('+prepare.outputs.map(()=>tuple).join(',')+',),');
  target=replace(target,map,lines(prepare,'let groups = ('+prepare.outputs.join(',')+',);'));
  target=replace(target,loop,lines(reduce,'total = '+reduce.outputs[0]+';\n        let value'));
  target+='\nconst _: () = { assert!(SUMS == '+p.groups+'); assert!(LANES == SUMS * COEFFICIENTS); };\n';
  const proof={source:p.target,target:identity(target),admission:p.admission,
    producer:graph.producer.key,fold:graph.fold.key,ordinals:graph.ordinals,
    tuple,group:p.producer,body:identity(body),bounds:p.bounds};
  return {target,proof};
}
if(import.meta.main){
  const [root,out]=process.argv.slice(2);
  const path=f=>join(root,'activations/src',f);
  const {target,proof}=lower(JSON.parse(read(join(out,'emission.json'))));
  assert.deepEqual(JSON.parse(read(join(root,'projection.json'))),projection);
  assert.equal(identity(read(path('simd.rs'))),proof.source);
  for(const name of ['packed.rs','grid.bin'])
    assert.deepEqual(readFileSync(path(name)),readFileSync('prism/products/'+name));
  writeFileSync(path('simd.rs'),target);
  console.log(JSON.stringify(proof,null,2));
}

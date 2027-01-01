import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {replace} from '../ready/lower.mjs';
import {lower} from './lower.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};

// The quantizer supplies signed sums. A prequantized tensor has no
// such producer in the graph. Validate its disclosed slice before the
// row loop. A zero-scale producer need not write any sums.
export function intake(){
  const {proof:{width,groups,parts}}=lower();
  const lanes=groups*parts.length*width;
  return `static bool prism_summary_valid(const block_q8_K *x) {
    _Static_assert(sizeof(x->qs)==${lanes},"activation size");
    _Static_assert(sizeof(x->bsums)/sizeof(*x->bsums)==${lanes/width},"summary size");
    if (x->d == 0) {
        for (size_t i=0;i<sizeof(x->qs);++i) if (x->qs[i]) return false;
        return true;
    }
    for (size_t i=0;i<sizeof(x->qs);i+=${width}) {
        int32_t sum=0;
        for (size_t j=0;j<${width};++j) sum+=x->qs[i+j];
        if (x->bsums[i/${width}]!=sum) return false;
    }
    return true;
}`;
}
export function bind(input){
  assert.equal(identity(input),projection.dispatcher);
  const [guard]=input.match(/else if \(type==GGML_TYPE_IQ3_[^\n]+\) \{/g);
  const codecs=guard.slice('else if ('.length,-3);
  const declaration='static void prism_tile(';
  const lease=intake();
  let output=replace(input,declaration,lease+'\n'+declaration);
  const grants=[...input.matchAll(/^( +)prism_tile\(src0, (.+), count, inputs, outputs, dst\);$/gm)];
  assert.equal(grants.length,input.split('prism_tile(').length-2);
  assert(grants.length);
  for(const [call,indent] of grants){
    const check=`if (src1->type == vec_dot_type && (${codecs})) {
                GGML_ASSERT(vec_dot_type==GGML_TYPE_Q8_K && ne10%QK_K==0);
                for (int64_t c=0;c<count;++c) {
                    const block_q8_K *q=inputs[c];
                    for (int64_t i=0;i<ne10/QK_K;++i) GGML_ASSERT(prism_summary_valid(q+i));
                }
            }`;
    output=replace(output,call,indent+check+'\n'+call);
  }
  return {output,proof:{source:projection.dispatcher,target:identity(output),lease:identity(lease),sites:grants.length}};
}
if(import.meta.main){
  const [src,dst]=process.argv.slice(2);
  const {output,proof}=bind(readFileSync(src,'utf8'));
  writeFileSync(dst,output,{flag:'wx'});
  console.log(JSON.stringify(proof,null,2));
}

// Physical adapters keep the owning graph's allocation, visibility guards
// and outer reduction. The only new value is an exact factored input view.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync,writeFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {bank} from './lower.mjs';
function once(text,from,to){
  assert.equal(text.split(from).length,2,'Unresolved consumer '+from);
  return text.replace(from,()=>to);
}
function check(){
  assert.deepEqual(bank.map(o=>o.shared),[['visible-key','head'],['head']]);
}

export function linux(runner){
  check();
  const start=runner.indexOf('        use super::ops::radix::{Factor, reduce};');
  assert(start>=0);
  const fragment=runner.slice(start,runner.indexOf('let sum = super::ops::contract(&weights_row, &dots)',start));
  const gate=fragment.indexOf('if *score == f32::NEG_INFINITY');
  assert(gate>0&&gate<fragment.indexOf('reduce(k, q, Some)'));
  const area='let mut factors = workspace(heads.checked_mul(width).ok_or(Overflow)?, Factor::default())?;';
  const loop='for (dot, q) in dots.iter_mut().zip(factors.chunks_exact(width as usize)) {';
  let code=once(fragment,'use super::ops::radix::{Factor, reduce};','use super::ops::{radix::Factor,prepare_view,prepared_pair};');
  code=once(code,area,`let mut bank = workspace(heads.checked_add(1).and_then(|n| n.checked_mul(width)).ok_or(Overflow)?,Factor::default())?;
                let (key_view, factors)=bank.split_at_mut(width as usize);`);
  code=once(code,loop,`prepare_view(k,key_view).ok_or(InvalidTensor)?;
                        ${loop}`);
  code=once(code,'reduce(k, q, Some)','prepared_pair(key_view, q)');
  return once(runner,fragment,code);
}

// The C planner and the worker query the same layout. The factor primitive
// comes from the Rust contraction unit. GGML supplies raw workspace, which
// must be initialized before it can be borrowed as a slice of Factors.
function adapter(lib){
  const original=lib.match(/#\[no_mangle\]\npub unsafe extern "C" fn prism_contract\([\s\S]*?\n\}/g);
  assert.equal(original?.length,1);
  const trap=original[0].match(/\.unwrap_or_else\(.*\)/)[0];
  return lib+`
#[no_mangle]
pub extern "C" fn prism_factor_words(n: usize) -> usize {
    const _: () = assert!(align_of::<ops::radix::Factor>() <= align_of::<f32>());
    const _: () = assert!(size_of::<ops::radix::Factor>().is_multiple_of(size_of::<f32>()));
    n.checked_mul(size_of::<ops::radix::Factor>() / size_of::<f32>()).unwrap()
}

#[no_mangle]
pub extern "C" fn prism_index_lane(n:usize,heads:usize,decoded:usize)->usize{
    assert!(n>0 && heads>0 && (decoded==n || decoded==0));
    prism_factor_words(n).checked_mul(heads.checked_add(1).unwrap())
        .and_then(|v|v.checked_add(heads))
        .and_then(|v|v.checked_add(decoded)).unwrap()
}

#[no_mangle]
pub unsafe extern "C" fn prism_prepare_view(n:usize, source:*const f32, dest:*mut f32) {
    use ops::radix::Factor;
    assert!(source.is_aligned() && dest.is_aligned());
    let dst=dest.cast::<Factor>();
    core::ptr::write_bytes(dst,0,n);
    ops::prepare_view(core::slice::from_raw_parts(source,n),
        core::slice::from_raw_parts_mut(dst,n))${trap}
}

${original[0].replace('fn prism_contract','fn prism_prepared_pair')
    .replace('ops::contract','ops::prepared_pair')
    .replaceAll(/from_raw_parts\(([ab]), n\)/g,'from_raw_parts($1.cast::<ops::radix::Factor>(), n)')}
`;
}

export function browser({cpu,ops,lib}){
  check();
  const prototype='size_t prism_factor_words(size_t);';
  const layoutAbi='size_t prism_index_lane(size_t,size_t,size_t);';
  const original='extern "C" float prism_contract(size_t, const float *, const float *);';
  const planner=`// temp buffer for dequantizing lightning indexer keys
                        const int64_t ne10 = node->src[1]->ne[0];
                        cur += sizeof(float)*ne10*n_tasks;`;
  cpu=once(cpu,planner,`extern ${layoutAbi}
                        const size_t width=node->src[1]->ne[0], heads=node->src[0]->ne[1];
                        GGML_ASSERT(node->src[1]->ne[0]==node->src[0]->ne[0] && width && heads);
                        const size_t decoded= node->src[1]->type==GGML_TYPE_F32 ? 0 : width;
                        const size_t lane=prism_index_lane(width,heads,decoded);
                        GGML_ASSERT(n_tasks>0 && SIZE_MAX/sizeof(float)/(size_t)n_tasks>=CACHE_LINE_SIZE_F32);
                        GGML_ASSERT(lane<=SIZE_MAX/sizeof(float)/(size_t)n_tasks-CACHE_LINE_SIZE_F32);
                        cur += sizeof(float)*lane*n_tasks;`);
  ops=once(ops,original,`${original}
extern "C" ${prototype}
extern "C" ${layoutAbi}
extern "C" void prism_prepare_view(size_t,const float *,float *);
${original.replace('prism_contract','prism_prepared_pair')}`);
  const start=ops.indexOf('void ggml_compute_forward_lightning_indexer(');
  assert(start>=0);
  const fragment=ops.slice(start,ops.indexOf('\n}',start));
  const cache='float * k_row_f32 = (float *) params->wdata + ith*(1*n_embd + CACHE_LINE_SIZE_F32);';
  const layout=`const size_t words=prism_factor_words(n_embd);
    const size_t decoded=k_to_float?(size_t)n_embd:0;
    const size_t lane=prism_index_lane(n_embd,n_head,decoded)+CACHE_LINE_SIZE_F32;
    GGML_ASSERT(lane<=params->wsize/sizeof(float)/(size_t)nth);
    float * k_row_f32=(float *)params->wdata+ith*lane;
    float * scores=k_row_f32+decoded;
    float * key_view=scores+n_head;
    float * query_view=key_view+words;`;
  let code=once(fragment,cache,layout);
  code=once(code,'std::vector<float> scores(n_head);','');
  code=once(code,'scores.data()','scores');
  const keys='for (int ik = ir0; ik < ir1; ++ik) {';
  code=once(code,keys,'bool prepared=false;\n            '+keys);
  const heads='for (int h = 0; h < n_head; ++h) {';
  const coordinate=code.match(/const float \* q_row = [^;]*;/g);
  assert.equal(coordinate?.length,1);
  const guard=code.indexOf('if (mask == -INFINITY)');
  assert(guard>code.indexOf(keys)&&guard<code.indexOf(heads));
  const pair='const float qk = prism_contract(n_embd, q_row, k_row_f32);';
  code=once(code,coordinate[0],'');
  code=once(code,heads,`if(!prepared) {
                    ${heads}
                        ${coordinate[0]}
                        prism_prepare_view(n_embd,q_row,query_view+h*words);
                    }
                    prepared=true;
                }
                prism_prepare_view(n_embd,k_row_f32,key_view);
                ${heads}`);
  code=once(code,pair,'const float qk = prism_prepared_pair(n_embd,query_view+h*words,key_view);');
  return {cpu,ops:once(ops,fragment,code),lib:adapter(lib)};
}
if(import.meta.main){
  const [kind,root,out]=process.argv.slice(2);
  assert(['linux','browser'].includes(kind));
  const file='llama.cpp/ggml/src/ggml-cpu/';
  const files=kind==='linux'?{runner:'runner.rs'}:{cpu:file+'ggml-cpu.c',ops:file+'ops.cpp',lib:'activations/src/lib.rs'};
  const input=Object.fromEntries(Object.entries(files).map(([key,path])=>[key,readFileSync(join(root,path),'utf8')]));
  const output=kind==='linux'?{runner:linux(input.runner)}:browser(input);
  const evidence={};
  for(const [key,path] of Object.entries(files)){
    writeFileSync(join(root,path),output[key]);
    evidence[key]={before:identity(input[key]),after:identity(output[key])};
  }
  writeFileSync(out,JSON.stringify(evidence,null,2)+'\n');
}

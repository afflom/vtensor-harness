// Bind a diagnostic to the actual GGML dispatch loop. One clock owner per
// graph. The dispatch includes nested calls, joins and asynchronous gathers.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {replace} from '../ready/lower.mjs';

const loop='for (int node_n = 0; node_n < cgraph->n_nodes && atomic_load_explicit(&tp->abort, memory_order_relaxed) != node_n; node_n++) {';
const enter='const int n_fused = ggml_cpu_try_fuse_ops(cgraph, node_n, &params, cplan);';
const join='ggml_barrier(state->threadpool);';
const next='if (node_n + 1 < cgraph->n_nodes) {\n            '+join;
export const fields=['calls','absorbed','dispatch','gathers','gather','join','products','coefficients'];
const declaration=`
    struct prism_cost { int64_t ${fields.join(', ')}; };
    struct prism_cost totals[GGML_OP_COUNT + GGML_TYPE_COUNT] = {0};
    struct prism_cost * active = NULL;
    const int64_t origin = state->ith ? 0 : ggml_time_us();
    int64_t begin = 0, done = 0;
    int visited = 0;
    `;
const dispatch=`
        if (!state->ith) {
            const bool dense = node->op == GGML_OP_MUL_MAT;
            active = &totals[dense ? GGML_OP_COUNT + node->src[0]->type : node->op];
            active->calls++;
            if (dense || node->op == GGML_OP_MUL_MAT_ID) {
                active->products += ggml_nelements(node)*node->src[0]->ne[0];
                if (dense) active->coefficients += ggml_nelements(node->src[0]);
            }
            prism_gathers = prism_gather_time = 0;
            begin = ggml_time_us();
        }
        `;
const done=`
        if (!state->ith) {
            done = ggml_time_us();
            active->dispatch += done - begin;
            active->absorbed += n_fused;
            active->gathers += prism_gathers;
            active->gather += prism_gather_time;
            visited += n_fused + 1;
        }
        `;
const settle=`
            if (!state->ith) {
                active->join += ggml_time_us() - done;
                active = NULL;
            }`;
const flush=`
    if (!state->ith) {
        const int64_t end = ggml_time_us();
        if (active) active->join += end - done;
        for (int i=0; i<GGML_OP_COUNT+GGML_TYPE_COUNT; ++i) {
            const struct prism_cost * r = &totals[i];
            if (!r->calls) continue;
            const bool dense = i >= GGML_OP_COUNT;
            fprintf(stderr,"PRISM_COST %s %s${fields.map(()=>' %lld').join('')}\\n",
                ggml_op_name(dense ? GGML_OP_MUL_MAT : i),
                dense ? ggml_type_name(i-GGML_OP_COUNT) : "-",
                ${fields.map(k=>'(long long)r->'+k).join(', ')});
        }
        fprintf(stderr,"PRISM_END %d %d %lld %zu\\n",cgraph->n_nodes,visited,
                (long long)(end-origin),sizeof(totals));
    }`;

export function program(body){
  let pos=-1;
  for(const step of [loop,'ggml_op_is_empty(node->op)','GGML_TENSOR_FLAG_COMPUTE',enter,
    'node_n += n_fused;','ggml_compute_forward(&params, node);','prism_kv_failed()',next,join]){
    const at=body.indexOf(step,pos+1);
    assert(at>pos,step);
    pos=at+step.length-1;
  }
  assert.equal(body.split(join).length,3);
  const edits=[[loop,declaration+loop],[enter,dispatch+enter],[next,done+next+settle]];
  let out=body;
  for(const [a,b] of edits)out=replace(out,a,b);
  const after=out.lastIndexOf(join)+join.length;
  out=out.slice(0,after)+flush+out.slice(after);
  let stripped=replace(out,flush,'');
  for(const [a,b] of edits.toReversed())stripped=replace(stripped,b,a);
  assert.equal(stripped,body);
  return out;
}
export function lower(source){
  const [body]=source.match(/^static thread_ret_t ggml_graph_compute_thread\(void \* data\) \{[^]*?^\}/m)??[];
  assert(body);
  const output=program(body);
  const symbol='extern void vtensor_gather(';
  const calls=source.match(/\bvtensor_gather\([^;\n]+\);/g);
  assert(calls?.length && source.split('vtensor_gather(').length===calls.length+2);
  const storage='static _Thread_local int64_t prism_gathers, prism_gather_time;\n';
  let code=replace(replace(source,body,output),symbol,storage+symbol);
  for(const call of new Set(calls)){
    assert(source.indexOf(call)>source.indexOf(symbol));
    const timed='do { const int64_t t0=ggml_time_us(); '+call+
      ' prism_gather_time+=ggml_time_us()-t0; ++prism_gathers; } while (0);';
    code=code.replaceAll(call,timed);
  }
  return {code,proof:{input:identity(source),output:identity(code),loop:identity(body),meter:identity(output),calls,fields}};
}
if(import.meta.main){
  const [input,output]=process.argv.slice(2);
  const {code,proof}=lower(readFileSync(input,'utf8'));
  writeFileSync(output,code,{flag:'wx'});
  console.log(JSON.stringify(proof,null,2));
}

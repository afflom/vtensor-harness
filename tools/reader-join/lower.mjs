// Specialize the release's existing team barrier by the audience of
// each edge. The arithmetic, ordinal selection, storage and JSPI call
// are emitted verbatim. The only retiring reader that needs to wake
// before publication is the thread acquiring the next exclusive lease.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {bindLifecycle} from '../../src/prism/execution.mjs';
import {readerJoin} from '../../prism/obligations/reader-join.mjs';
import {replace} from '../ready/lower.mjs';
import prior from '../../prism/graph-cost/dispatch.json' with {type:'json'};
import receipt from '../../prism/reader-join/admission.json' with {type:'json'};
import dispatch from '../../prism/dispatch/binding.json' with {type:'json'};
const {guest}=bindLifecycle({...receipt,prismModel:receipt.validation.prismModel});
export const effects={
  sites:['route','activation','counter','descriptor','operand'],
  issue:{read:['route'],write:['descriptor','operand']},
  setup:{read:['route'],write:['activation','counter']},
  borrow:{read:['route','activation','descriptor','operand'],write:['counter']}
};
export const resolve=(contracts=effects)=>readerJoin(contracts,guest.kappa_eval);
function region(text,start,end){
  const a=text.indexOf(start),b=text.indexOf(end,a+start.length);
  assert(a>=0&&b>a,start);
  return text.slice(a,b);
}
function ordered(body,...parts){
  let i=0;
  for(const p of parts){
    const j=body.indexOf(p,i);assert(j>=i,p);i=j+p.length;
  }
}
export function adapter(c){
  const collective=region(c,'void ggml_barrier(struct ggml_threadpool * tp) {','void ggml_threadpool_chunk_set(');
  const arrival=region(collective,'int n_passed =','    if (n_barrier ==');
  const parked=region(collective,'while (atomic_load_explicit','\n#endif\n}');
  const signal=collective.match(/__builtin_wasm_memory_atomic_notify\([^;]+;/)[0];
  const sleep=parked.match(/__builtin_wasm_memory_atomic_wait32\([^;]+;/)[0];
  const participants=signal.match(/, (n_threads - 1)\);/)[1];
  const step=arrival.match(/&tp->n_barrier, (1), memory_order_seq_cst/)[1];
  ordered(collective,'n_threads == 1',arrival,'n_barrier == ('+participants+')',
    'atomic_store_explicit(&tp->n_barrier, 0','atomic_fetch_add_explicit(&tp->n_barrier_passed, 1, memory_order_seq_cst)',signal,parked);
  const site=(s)=>replace(s,'&tp->n_barrier_passed','&tp->n_barrier');
  const wake=replace(site(signal),participants,step);
  const wait=replace(site(sleep),'n_passed','readers');
  return {arrival,parked,participants,step,wake,wait,source:identity(collective)};
}

export function specialize(primitives,plan=resolve()){
  // Refuse a changed topology. A setup writer sharing any site with
  // acquisition would invalidate moving that join to publication.
  assert.deepEqual(plan,resolve());
  assert(!plan.start.wait.length&&plan.replace.wait.length);
  const {arrival,parked,participants,step,wake,wait}=primitives;
  const {admission}=dispatch.input;
  const [head,before,read,after,end]=admission.trimEnd().split('\n');
  assert.equal(before,after);
  const join=before.trim();
  const [call]=prior.calls.filter(x=>read.includes(x));
  assert.equal(read.trim(),'if (ith == 0) '+call);
  // The generation snapshot precedes the arrival increment. The final
  // peer signals the count, then parks on the existing generation.
  // Only the owner can advance that generation, after vtensor_gather.
  const next=[head,
    '                struct ggml_threadpool * tp = params->threadpool;',
    '                const int n_threads = nth;',
    '                if (prism_borrowed && ith != 0) {',
    '                    '+arrival.trim(),
    '                    if (n_barrier + '+step+' == '+participants+') '+wake,
    '                    '+parked.trim(),
    '                } else {',
    '                    if (ith == 0) {',
    '                        if (prism_borrowed) {',
    '                            int readers;',
    '                            while ((readers = atomic_load_explicit(&tp->n_barrier, memory_order_seq_cst)) != '+participants+') {',
    '                                '+wait,
    '                            }',
    '                        }',
    '                        '+call,
    '                    }',
    '                    '+join,
    '                }',
    '                prism_borrowed = true;',
    end].join('\n');
  return {next,join};
}

export function lower(c){
  assert.equal(identity(c),prior.input,'Unrecognized release');
  const body=region(c,'static void ggml_compute_forward_mul_mat_id(', '\n/////////////////////////////////');
  const {admission,before,layout,selector}=dispatch.input;
  const setup=region(body,'    // reset current_chunk','    int gathered = 0;');
  assert.equal(identity(setup),before);
  assert.equal(identity(region(body,'    int gathered = 0;', '        const char * src0_cur;')),selector);
  assert.equal(identity(region(body,'            src0_cur = (const char *)((const uintptr_t *)pages)','        } else {')),layout);
  const paged=body.match(/const bool paged = ([^;]+);/)[1];
  assert.equal(paged,'vtensor_paged(src0)');
  ordered(body,'const struct ggml_tensor * route = dst->src[5]','matrix_row_counts = route->data',
    'incr_ptr_aligned(&wdata_cur, CACHE_LINE_SIZE * n_as','ggml_tiled_wdata_size(nth, dst)',
    'wdata_cur - (char *) params->wdata',setup,'if (paged) {','pages >= (char *)wdata_cur',
    admission,'src0_cur = (const char *)((const uintptr_t *)pages)','ggml_compute_forward_mul_mat_id_one_chunk(');
  const primitives=adapter(c),plan=resolve();
  const {next,join}=specialize(primitives,plan);
  assert(setup.trimEnd().endsWith(join));
  const init=replace(setup,join,'if (!'+paged+') '+join+'\n    bool prism_borrowed = false;');
  const modified=replace(replace(body,setup,init),admission,next+'\n');
  const code=replace(c,body,modified);
  assert.equal(replace(replace(code,init,setup),next+'\n',admission),c);
  const proof={input:prior.input,output:identity(code),program:plan.key,primitives,
    owner:identity(next),selection:selector,setup:before,layout};
  return {code,proof};
}
if(import.meta.main){
  const [src,dest]=process.argv.slice(2);
  const {code,proof}=lower(readFileSync(src,'utf8'));
  writeFileSync(dest,code,{flag:'wx'});
  console.log(JSON.stringify(proof,null,2));
}

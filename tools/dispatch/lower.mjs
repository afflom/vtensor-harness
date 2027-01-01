// Factor the admitted row invocation over the immutable views of a
// single descriptor. The row kernel and its ordered column loop are
// retained byte for byte. No additional workspace or pointer table.
import {demand} from '../../prism/obligations/demand.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';

export const names=['projections','groups','experts','tiles','columns','observed','ownerUs','joinUs','gatherUs'];
const clock='emscripten_get_now()';
export function meter(){
  return `#include <emscripten/emscripten.h>
// Owned by the same thread as vtensor_gather. Read at completion.
enum { ${names.map(k=>'prism_'+k).join(', ')}, prism_fields };
static double prism_dispatch[prism_fields];
EMSCRIPTEN_KEEPALIVE double prism_dispatch_observation(size_t i) {
    GGML_ASSERT(i < prism_fields);
    return prism_dispatch[i];
}

`;
}
const region=(body,start,end)=>{
  const begin=body.indexOf(start);
  const limit=body.indexOf(end,begin+start.length);
  assert(begin>=0&&limit>begin,start);
  return body.slice(begin,limit);
};
export function extract(text){
  const kernel=region(text,'static void ggml_compute_forward_mul_mat_id_one_chunk(', 'static void ggml_compute_forward_mul_mat_id_scale(');
  const dispatch=region(text,'static void ggml_compute_forward_mul_mat_id(', '\n/////////////////////////////////');
  const axis=key=>Number(kernel.match(new RegExp('const int64_t '+key+' = ([0-9]+);'))[1]);
  const rows=axis('blck_0'),columns=axis('blck_1');
  assert(rows>0&&columns>0);
  for(const phrase of ['col += blck_1','matrix_rows[col + j]','col!=0','ir0_start, ir0_end, blck_0, count',
    '(unsigned)(ir0_end-ir0_start),memory_order_release'])assert(kernel.includes(phrase),phrase);
  const before=region(dispatch,'    // reset current_chunk','    int gathered = 0;');
  for(const phrase of ['cur_a = ith; cur_a < n_as; cur_a += nth',
    '(atomic_int *)(atomic_current_chunk + cur_a)','*current_chunk_ctr = nth;'])
    assert(before.includes(phrase),phrase);
  assert(before.trimEnd().endsWith('ggml_barrier(params->threadpool);'));
  const admission=region(dispatch,'            if (gathered == 0) {','            src0_cur = ');
  assert.equal(admission.trim(),`if (gathered == 0) {
                ggml_barrier(params->threadpool);
                if (ith == 0) vtensor_gather(src0, pages, matrix_row_counts, sizeof(int64_t), cur_a, n_ids, n_as, 1);
                ggml_barrier(params->threadpool);
            }`);
  const invoke=region(dispatch,'            ggml_compute_forward_mul_mat_id_one_chunk(', '\n            if (nth >=').trimEnd();
  const claim=region(dispatch,'            current_chunk = atomic_fetch_add_explicit(', '\n');
  const selector=region(dispatch,'    int gathered = 0;', '        const char * src0_cur;');
  for(const phrase of ['cur_a = 0; cur_a < n_as; ++cur_a','cne1 = matrix_row_counts[cur_a]',
    'cne1 == 0','if (!paged &&'])assert(selector.includes(phrase),phrase);
  assert(dispatch.includes('const int64_t nr0 = ne01;'));
  assert(dispatch.includes('const int64_t nr1 = cne1;'));
  const layout=region(dispatch,'            src0_cur = (const char *)((const uintptr_t *)pages)', '        } else {');
  assert(layout.includes('n_ids+gathered')&&layout.includes('(gathered + 1) % n_ids'));
  return {rows,columns,kernel:identity(kernel),source:identity(dispatch),selector:identity(selector),
    before:identity(before),layout:identity(layout),admission,invoke,claim};
}

// A descriptor is the physical scope of this indexed expression. A
// column is an incidence within an expert, not a dense model axis.
// Each call retains the entire reduction inside the admitted kernel.
export function domain(input){
  const {kernel,admission,layout,selector,invoke}=input;
  return demand({
    axes:['expert','tile','incidence'],
    sources:[['published','lease','immutable',['expert']],
      ['coordinate','row','seed',['expert','tile']],
      ['activation','mapped-input','seed',['expert','incidence']]],
    instructions:{
      resolve:{inputs:['lease','row'],output:'view',law:identity({admission,layout,selector})},
      consume:{inputs:['view','mapped-input'],output:'result',law:identity({kernel,invoke})}
    },
    nodes:{operand:['resolve','published','coordinate'],result:['consume','operand','activation']},
    observations:[['result','result',['expert','tile','incidence']]]
  });
}

function ownership(input){
  const {manifest:{ports,steps,schedule,release,roots}}=domain(input);
  const [region]=schedule;
  assert.equal(schedule.length,1);
  const [view,consume]=region.steps.map(index=>steps[index]);
  // The worker owns the view's complete support. Only the additional
  // incidence axis may be delegated to the ordered inner loop.
  assert.deepEqual(view.axes,ports[1].axes);
  assert.deepEqual(consume.axes,roots[0].write);
  assert.deepEqual(consume.axes.slice(0,-1),view.axes);
  assert.deepEqual(release[consume.step],[view.step]);
  assert.deepEqual(consume.bound,[]);
  return {rows:input.rows,columns:input.columns};
}

// A worker's ticket is relative to the whole published descriptor. All
// workers visit the same non-empty experts in order, including a worker
// whose next ticket skips one or more of them. No turn can wrap the prefix.
export function project(input){
  const {admission,invoke,claim}=input;
  const {rows,columns}=ownership(input);
  assert(Number.isSafeInteger(columns)&&columns>0);
  assert.match(claim,/^\s*current_chunk = atomic_fetch_add_explicit\(current_chunk_ctr, 1, memory_order_relaxed\);$/);
  assert(Number.isSafeInteger(rows)&&rows>0);
  const barrier=admission.split('\n')[1],read=admission.split('\n')[2];
  const entry=`    int gathered = 0;
    atomic_int * prism_cursor = NULL;
    int64_t prism_first = 0, prism_ticket = 0;
    double prism_returned = 0;`;
  const gather=`            if (gathered == 0) {
                if (prism_cursor) {
                    const double arrived = ith == 0 ? ${clock} : 0;
    ${barrier}
                    if (ith == 0) {
                        const double joined = ${clock};
                        prism_dispatch[prism_observed]++;
                        prism_dispatch[prism_ownerUs] += (arrived-prism_returned)*1000;
                        prism_dispatch[prism_joinUs] += (joined-arrived)*1000;
                    }
                } else if (ith == 0) {
                    prism_dispatch[prism_projections]++;
                }
                prism_cursor = (atomic_int *)(atomic_current_chunk + cur_a);
                prism_first = 0;
                prism_ticket = ith;
                const double called = ith == 0 ? ${clock} : 0;
${read}
                if (ith == 0) {
                    prism_returned = ${clock};
                    prism_dispatch[prism_groups]++;
                    prism_dispatch[prism_gatherUs] += (prism_returned-called)*1000;
                }
${barrier}
            }
`;
  const schedule=`        if (paged) {
            const int64_t tile_rows = ${rows};
            const int64_t tiles = nr0/tile_rows + (nr0%tile_rows != 0);
            GGML_ASSERT(nr0>0 && nr1>0 && nth>0 && n_ids>0);
            // Every worker can claim one past the end. The descriptor
            // bound also covers a partial final group.
            GGML_ASSERT(tiles <= (INT_MAX-nth)/n_ids);
            const int64_t last = prism_first + tiles;
            if (ith == 0) {
                prism_dispatch[prism_experts]++;
                prism_dispatch[prism_tiles] += tiles;
                prism_dispatch[prism_columns] += nr1;
            }
            while (prism_ticket < last) {
                const int64_t ir0_start = (prism_ticket-prism_first)*tile_rows;
                const int64_t ir0_end = MIN(ir0_start+tile_rows,nr0);
                const int64_t ir1_start = 0, ir1_end = nr1;
    ${invoke.replaceAll('\n','\n    ')}
    ${claim.replace('current_chunk =','prism_ticket =').replace('current_chunk_ctr','prism_cursor')}
            }
            prism_first = last;
            continue;
        }
`;
  return {entry,gather,schedule};
}
export function lower(text){
  const input=extract(text);
  const {entry,gather,schedule}=project(input);
  const fn=region(text,'static void ggml_compute_forward_mul_mat_id(', '\n/////////////////////////////////');
  const change=(s,k,v)=>{
    assert.equal(s.split(k).length,2,k);
    return s.replace(k,()=>v);
  };
  let result=change(fn,'    int gathered = 0;',entry);
  result=change(result,input.admission,gather);
  const key='        int chunk_size = ';
  result=change(result,key,schedule+'\n'+key);
  const body=meter()+result;
  const target=change(text,fn,body);
  return {target,record:{input,domain:domain(input),names,code:identity(project(input)),original:identity(text),target:identity(target)}};
}
if(import.meta.main){
  const [source,out]=process.argv.slice(2);
  const {target,record}=lower(readFileSync(source,'utf8'));
  writeFileSync(out,target,{flag:'wx'});
  console.log(JSON.stringify(record,null,2));
}

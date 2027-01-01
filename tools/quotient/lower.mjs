// Bind the signed quotient to the admitted GGML row and exact IQ3 codecs.
// The comparison image aborts before publishing any differing output.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {magnitude,lowerMagnitude} from '../../prism/obligations/magnitude.mjs';
import {lower as scaled} from '../scaled/lower.mjs';
import {extract} from '../dispatch/lower.mjs';
import {replace} from '../ready/lower.mjs';

export const names=['projections','experts','columns','blocks','terms','nonzero','classes','units','empty','rows','checkedRows'];
export function derive(){
  const {proof:p}=scaled();
  assert.equal(p.bounds.bits,Int32Array.BYTES_PER_ELEMENT*8);
  const {activation,magnitude:max,factor}=p.args;
  assert.deepEqual(activation,[-(2**7),2**7-1]);
  const plan=magnitude({width:p.lanes*p.groups,input:-activation[0],coefficient:max*factor,bits:p.bounds.bits});
  assert.deepEqual(p.bounds.stages.at(-1),[-plan.maxProduct,plan.maxProduct].map(String));
  return {plan,codec:identity(p)};
}

export function arithmetic(plan,rows){
  assert(Number.isSafeInteger(rows)&&rows>0);
  return lowerMagnitude(plan,{
    partition:({input,width})=>`const _: () = assert!(rows::LANES == ${width} && i8::MIN.unsigned_abs() as usize == ${input});
#[no_mangle]
pub unsafe extern "C" fn prism_compare(high:u32,width:usize,stride:usize,base:*const u8,n:usize,input:*const Activation,expected:*const f32){
    let grid=if high!=0 {rows::Grid::Explicit} else {rows::Grid::Indexed};
    let mut accum=[0.0f32;${rows}];
    assert!(n<=accum.len() && width%rows::LANES==0 && stride==width/rows::LANES*grid.bytes());
    for b in 0..width/rows::LANES {
        let x=&*input.add(b);
        let mut seen=[false;${input+1}];
        let mut keys=[0u8;${input}];
        let mut count=0;
        seen[0]=true;
        for code in x.codes.iter(){
            let key=code.unsigned_abs();
            if !seen[key as usize] {
                seen[key as usize]=true;
                keys[count]=key;
                count+=1;
            }
        }
        for r in 0..n {
            let raw=core::slice::from_raw_parts(base.add(r*stride+b*grid.bytes()),grid.bytes());
            let weight=rows::Expert::prepare(grid,raw).unwrap();
            accum[r]+=weight.grouped(x.scale,&x.codes,&keys[..count]);
        }
    }
    for r in 0..n {
        assert_eq!(grid.normalize(accum[r]).unwrap().to_bits(),(*expected.add(r)).to_bits());
    }
}
`,
    scatter:(entry,{input})=>({entry,body:`impl Expert {
    pub fn grouped(&self,d:f32,x:&[i8;LANES],keys:&[u8])->f32 {
        let mut sums=[0i32;${input+1}];
        for (&code,&weight) in x.iter().zip(self.coefficients.iter()){
            let v=i32::from(weight);
            sums[code.unsigned_abs() as usize]+=if code<0 {-v} else {v};
        }
`}),
    fold:({entry,body})=>({entry,body:body+`        let mut total=0i32;
        for &key in keys {
            let value=sums[key as usize];
            total+=if key==1 {value} else {i32::from(key)*value};
        }
        assert_eq!(total,integer_product(&self.coefficients,x));
        (self.scale*d)*(total as f32)
    }
}
`})
  });
}

function instrument(text,plan){
  const {width,input}=plan.domain;
  const edit=(key,value)=>{text=replace(text,key,value);};
  const tile='static void prism_tile(';
  const begin=text.indexOf(tile);
  const signature=text.slice(begin,text.indexOf(') {',begin));
  assert(signature.endsWith('const struct ggml_tensor * dst'));
  edit(signature,`#include <emscripten/emscripten.h>
enum { ${names.map(k=>'support_'+k).join(', ')}, support_fields };
static double support[support_fields];
static _Atomic uint64_t compared;
extern void prism_compare(unsigned,size_t,size_t,const void *,size_t,const void *,const float *);
EMSCRIPTEN_KEEPALIVE double prism_dispatch_observation(size_t i) {
    GGML_ASSERT(i<support_fields);
    if (i==support_checkedRows) return (double)atomic_load_explicit(&compared,memory_order_relaxed);
    return support[i];
}
${signature}, bool routed`);
  for(const [args,flag] of [['base, NULL','false'],['src0_cur, view','true']]){
    const call=`prism_tile(src0, ${args}, ir0_start, ir0_end, blck_0, count, inputs, outputs, dst`;
    edit(call+');',call+', '+flag+');');
  }
  const store='store(tile[j], outputs[j] + i*dst->nb[0], rows);';
  edit(store,`if (routed) {
                GGML_ASSERT(base && (type==GGML_TYPE_IQ3_S || type==GGML_TYPE_IQ3_XXS));
                prism_compare(type==GGML_TYPE_IQ3_S,weight->ne[0],weight->nb[1],base+i*weight->nb[1],rows,inputs[j],tile[j]);
                atomic_fetch_add_explicit(&compared,rows,memory_order_relaxed);
            }
            ${store}`);
  // Use the actual incidence addressing and input conversion of the selected kernel.
  const admission=extract(text).admission;
  const declaration=text.indexOf('const void * wdata = ',text.indexOf(admission));
  const data=text.slice(declaration,text.indexOf(';',text.indexOf('const size_t row_size = ',declaration))+1);
  assert(data.includes('ggml_row_size(vec_dot_type, ne10)'));
  const mapping=text.indexOf('const struct mmid_row_mapping row = matrix_rows[col + j];');
  const offset=replace(text.slice(mapping,text.indexOf('inputs[j] = ',mapping)).trimEnd(),'col + j','offsets[e] + j');
  const gather=admission.trim().split('\n')[2].trim();
  edit(gather,`if (ith==0 && offsets[cur_a]==0) {
                    GGML_ASSERT(vec_dot_type==GGML_TYPE_Q8_K && ne10%${width}==0);
                    GGML_ASSERT(type==GGML_TYPE_IQ3_S || type==GGML_TYPE_IQ3_XXS);
                    _Static_assert(sizeof(((block_q8_K *)0)->qs)==${width},"activation width");
                    ${data}
                    support[support_projections]++;
                    for(int64_t e=0;e<n_as;++e) {
                        if(matrix_row_counts[e]) support[support_experts]++;
                        for(int64_t j=0;j<matrix_row_counts[e];++j) {
                            ${offset}
                            const block_q8_K *x=(const block_q8_K *)((const char *)wdata+offset);
                            support[support_columns]++;
                            support[support_rows]+=ne01;
                            support[support_terms]+=ne01*ne10;
                            for(int64_t b=0;b<ne10/${width};++b) {
                                bool seen[${input+1}]={true};
                                int classes=0, nonzero=0;
                                for(size_t k=0;k<${width};++k) {
                                    const int m=abs((int)x[b].qs[k]);
                                    nonzero+=m!=0;
                                    classes+=!seen[m];
                                    seen[m]=true;
                                }
                                support[support_blocks]+=ne01;
                                support[support_nonzero]+=ne01*nonzero;
                                support[support_classes]+=ne01*classes;
                                support[support_units]+=ne01*seen[1];
                                support[support_empty]+=ne01*(classes==0);
                            }
                        }
                    }
                }
                ${gather}`);
  return text;
}

if(import.meta.main){
  const [source,out,path]=process.argv.slice(2);
  const read=f=>readFileSync(f,'utf8');
  const rows=join(path,'rows.rs'),lib=join(path,'lib.rs');
  const cpu=read(source),input=extract(cpu);
  const {plan,codec}=derive();
  const {entry,body}=arithmetic(plan,input.rows);
  const original=[cpu,read(rows),read(lib)];
  const after=[instrument(cpu,plan),original[1]+'\n'+body,original[2]+'\n'+entry];
  writeFileSync(out,after[0],{flag:'wx'});
  writeFileSync(rows,after[1]);
  writeFileSync(lib,after[2]);
  console.log(JSON.stringify({codec,plan:identity(plan),tileRows:input.rows,program:identity({entry,body}),
    source:original.map(s=>identity(s)),target:after.map(s=>identity(s))},null,2));
}

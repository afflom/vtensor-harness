// Realize the certified integer factorization without the comparison path.
// The input partition is shared by rows, and one prepared weight by columns.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {replace} from '../ready/lower.mjs';
import {extract} from '../dispatch/lower.mjs';
import {arithmetic,derive} from './lower.mjs';
import {identity} from '../../src/prism/intent.mjs';
import witness from '../../prism/quotient/binding.json' with {type:'json'};

export function specialize(cpu,rows,lib){
  const input=extract(cpu);
  const {plan}=derive();
  const program=arithmetic(plan,input.rows);
  assert.deepEqual([cpu,rows,lib].map(x=>identity(x)),witness.source);
  assert.equal(identity(program),witness.program);
  const body=replace(program.body,'        assert_eq!(total,integer_product(&self.coefficients,x));\n','');
  const locate=(a,b)=>{
    const start=program.entry.indexOf(a),stop=program.entry.indexOf(b,start);
    assert(start>=0&&stop>start);
    return program.entry.slice(start,stop);
  };
  const partition=locate('        let mut seen=', '        for r in 0..n');
  const prepare=locate('            let raw=', '            accum[r]+=');
  const {columns}=input;
  const entry=locate('const _:','pub unsafe')+`pub unsafe extern "C" fn prism_grouped(high:u32,width:usize,stride:usize,base:*const u8,n:usize,
    inputs:*const *const Activation,count:usize,output:*mut f32,pitch:usize){
    let grid=if high!=0 {rows::Grid::Explicit} else {rows::Grid::Indexed};
    assert!(count<=${columns} && n<=pitch && width%rows::LANES==0 && stride==width/rows::LANES*grid.bytes());
    let mut accum=[[0.0f32;${input.rows}];${columns}];
    assert!(n<=accum[0].len());
    for b in 0..width/rows::LANES {
        let mut sets=[([0u8;${plan.domain.input}],0usize);${columns}];
        for j in 0..count {
            let x=&*(*inputs.add(j)).add(b);
${partition.trimEnd()}
            sets[j]=(keys,count);
        }
        for r in 0..n {
${prepare.trimEnd()}
            for j in 0..count {
                let x=&*(*inputs.add(j)).add(b);
                let (keys,len)=&sets[j];
                accum[j][r]+=weight.grouped(x.scale,&x.codes,&keys[..*len]);
            }
        }
    }
    for j in 0..count {
        for r in 0..n {
            *output.add(j*pitch+r)=grid.normalize(accum[j][r]).unwrap();
        }
    }
}
`;
  // Specialize only the routed invocation. Dense products and physical
  // publication retain their existing contracts. This trial admits raw views.
  const call='prism_tile(src0, src0_cur, view, ir0_start, ir0_end, blck_0, count, inputs, outputs, dst);';
  const result=replace(cpu,call,`GGML_ASSERT(src0_cur && !view && (type==GGML_TYPE_IQ3_S || type==GGML_TYPE_IQ3_XXS));
            extern void prism_grouped(unsigned,size_t,size_t,const void*,size_t,const void * const *,size_t,float *,size_t);
            const ggml_from_float_t store = type_traits_cpu[dst->type].from_float;
            GGML_ASSERT(store);
            float tile[count][blck_0];
            for (int64_t i=ir0_start;i<ir0_end;i+=blck_0) {
                const int64_t rows=MIN(blck_0,ir0_end-i);
                prism_grouped(type==GGML_TYPE_IQ3_S,src0->ne[0],src0->nb[1],src0_cur+i*src0->nb[1],
                              rows,inputs,count,&tile[0][0],blck_0);
                for (int64_t j=0;j<count;++j) store(tile[j],outputs[j]+i*dst->nb[0],rows);
            }`);
  const after=[result,rows+'\n'+body,lib+'\n'+entry];
  return {after,record:{proof:identity(witness),rows:input.rows,columns,target:after.map(t=>identity(t))}};
}
if(import.meta.main){
  const [original,output,path]=process.argv.slice(2);
  const files=[original,join(path,'rows.rs'),join(path,'lib.rs')];
  const {after,record}=specialize(...files.map(f=>readFileSync(f,'utf8')));
  files[0]=output;
  after.forEach((data,i)=>writeFileSync(files[i],data,i?{}:{flag:'wx'}));
  console.log(JSON.stringify(record,null,2));
}

// Derive the observation boundary from the released conversion barrier,
// row selector and input ABI. This module never modifies an arithmetic call.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {fibres} from '../../prism/obligations/column-fibres.mjs';
import {lowerSupport} from '../../prism/obligations/support.mjs';
import {derive} from '../quotient/lower.mjs';
import {derive as scope} from '../linear-use/lower.mjs';
import {layout} from '../grid-index/lower.mjs';
import {meter,names as previous} from '../dispatch/lower.mjs';
import {replace} from '../ready/lower.mjs';
import parent from '../../prism/linear-use/projection.json' with {type:'json'};
import dispatch from '../../prism/dispatch/binding.json' with {type:'json'};

export function compile(){
  const {plan:{domain},codec}=derive();
  const {proof}=scope();
  assert.equal(proof.target,parent.linear.target);
  const [read]=parent.plan.relation.scope.reads;
  assert.deepEqual(read.sharedOver,proof.independent);
  const levels={scalar:Int8Array.BYTES_PER_ELEMENT,grid:layout().grid,group:proof.lanes,block:domain.width};
  assert.equal(proof.groups*proof.lanes,domain.width);
  for(const width of Object.values(levels))assert.equal(domain.width%width,0);
  const program=fibres(domain);
  return {program,levels,domain,codec,scope:proof.decision};
}
const binding=compile();
const fields=['empty','duplicate','opposite','proportional','independent','absent'];
export const names=['projections','experts','columns','outputRows','terms','coefficients','emptyLeaves','emptyBytes','duplicateRows',
  ...Object.keys(binding.levels).flatMap(l=>fields.map(f=>l+'_'+f))];

export function compareBody(){
  const {lines,outputs:[same,negative,line]}=lowerSupport(binding.program,['x[t]','y[t]','x[k]','y[k]'],{
    neg:a=>'-(int)'+a,mul:(a,b)=>'(int)'+a+'*(int)'+b,eq:(a,b)=>a+'=='+b
  });
  return lines.map(s=>replace(s,'let ','const int ')).join('\n')+
    '\nif (!'+line+') { aligned=false; break; }\nequal &= '+same+'; reversed &= '+negative+';';
}

// The first occurrence of a class remains a dependency. An identical
// member takes precedence over an opposite one, then proportionality.
// No input-sized array, sampled column count or retained coordinate list.
export function level(label,width,offset){
  const charge=f=>'prism_dispatch[prism_'+label+'_'+f+']+=ne01*span;';
  return `{
    const size_t span=${width};
    for(size_t r=0;r<sizeof(((block_q8_K *)0)->qs);r+=span){
      bool required=false;
      for(int64_t col=0;col<matrix_row_counts[e];++col){
        const int8_t *x;
        { const int64_t j=col;
          ${offset}
          x=((const block_q8_K *)((const char *)wdata+offset))[b].qs+r;
        }
        size_t k=0;
        while(k<span && !x[k])++k;
        if(k==span){${charge('empty')} continue;}
        required=leaf=true;
        bool same=false,opposite=false,proportional=false;
        for(int64_t j=0;j<col && !same;++j){
          ${offset}
          const int8_t *y=((const block_q8_K *)((const char *)wdata+offset))[b].qs+r;
          if(!y[k])continue;
          bool equal=true,reversed=true,aligned=true;
          for(size_t t=0;t<span;++t){
            ${compareBody()}
          }
          if(aligned){same|=equal; opposite|=reversed; proportional=true;}
        }
        if(same){${charge('duplicate')}}
        else if(opposite){${charge('opposite')}}
        else if(proportional){${charge('proportional')}}
        else{${charge('independent')}}
      }
      if(!required){${charge('absent')}}
    }
  }`;
}

export function lower(source){
  assert.equal(identity(source),parent.dispatcher);
  const {admission}=dispatch.input;
  assert.equal(source.split(admission).length,2);
  const declaration=source.indexOf('const void * wdata = ',source.indexOf(admission));
  const data=source.slice(declaration,source.indexOf(';',source.indexOf('const size_t row_size = ',declaration))+1);
  assert(data.includes('ggml_row_size(vec_dot_type, ne10)'));
  const mapping=source.indexOf('const struct mmid_row_mapping row = matrix_rows[col + j];');
  const offset=replace(source.slice(mapping,source.indexOf('inputs[j] = ',mapping)).trimEnd(),'col + j','offsets[e] + j');
  assert(offset.endsWith(';')&&offset.includes('const size_t offset'));
  const gather=admission.trim().split('\n')[2].trim();
  assert(gather.includes('vtensor_gather('));
  const list=xs=>xs.map(x=>'prism_'+x).join(', ');
  const header=replace(meter(),list(previous),list(names));
  const {domain,program,levels,codec,scope}=binding;
  const probe=`if(ith==0 && offsets[cur_a]==0){
    GGML_ASSERT(vec_dot_type==GGML_TYPE_Q8_K && ne10%${domain.width}==0);
    GGML_ASSERT(type==GGML_TYPE_IQ3_S || type==GGML_TYPE_IQ3_XXS);
    _Static_assert(sizeof(((block_q8_K *)0)->qs)==${domain.width},"unbound input");
    ${data}
    prism_dispatch[prism_projections]++;
    for(int64_t e=0;e<n_as;++e){
      if(!matrix_row_counts[e])continue;
      bool leaf=false;
      prism_dispatch[prism_experts]++;
      prism_dispatch[prism_coefficients]+=ne01*ne10;
      for(int64_t col=0;col<matrix_row_counts[e];++col){
        prism_dispatch[prism_columns]++;
        prism_dispatch[prism_outputRows]+=ne01;
        prism_dispatch[prism_terms]+=ne01*ne10;
        const void *x;
        { const int64_t j=col;
          ${offset}
          x=(const char *)wdata+offset;
        }
        for(int64_t j=0;j<col;++j){
          ${offset}
          if(!memcmp(x,(const char *)wdata+offset,row_size)){
            prism_dispatch[prism_duplicateRows]+=ne01;
            break;
          }
        }
      }
      for(int64_t b=0;b<ne10/${domain.width};++b){
        ${Object.entries(levels).map(([name,width])=>level(name,width,offset)).join('\n')}
      }
      if(!leaf){
        prism_dispatch[prism_emptyLeaves]++;
        prism_dispatch[prism_emptyBytes]+=nb02;
      }
    }
  }
  `;
  const marker='static void ggml_compute_forward_mul_mat_id(';
  const target=replace(replace(source,marker,header+marker),gather,probe+gather);
  assert.equal(replace(replace(target,header,''),probe,''),source);
  return {target,proof:{source:parent.dispatcher,target:identity(target),domain,levels,codec,scope,
    program:program.key,location:identity({admission,data,offset}),names}};
}
if(import.meta.main){
  const [input,output]=process.argv.slice(2);
  const {target,proof}=lower(readFileSync(input,'utf8'));
  writeFileSync(output,target,{flag:'wx'});
  console.log(JSON.stringify(proof,null,2));
}

// Execute the original boundary test on the first non-linear support too.
// Preserve all consumer witnesses, including a trap before any output.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import assert from 'node:assert/strict';
import {linear} from '../../prism/obligations/linear.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};
const {linearAt}=linear(projection.plan.relation.scope,(xs,ys)=>xs.filter(x=>!ys.includes(x)));
const count=projection.plan.placement.heights.findIndex((_,i)=>!linearAt(i+1))+1;
assert(count>1);
const base=new URL('../linear-use/scales.mjs',import.meta.url);
registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==base.href)return r;
  let source=Buffer.from(r.source).toString();
  const edit=(a,b)=>{source=replace(source,a,b);};
  edit('const result=new Float32Array(memory.buffer,output,1);',
       'const count='+count+'; const result=new Float32Array(memory.buffer,output,rows*count);');
  edit('memory.buffer,output,1','memory.buffer,output,rows*count');
  edit('new Uint32Array(extent)','new Uint32Array(extent*count)');
  edit('addresses,xstride,1,output','addresses,xstride,count,output');
  edit('assert(Number.isFinite(result[0]));\n    products[i]=bits[0];',
       'for(let j=0;j<count;j++){assert(Number.isFinite(result[rows*j]));products[i*count+j]=bits[rows*j];}');
  edit('const before=bits[0];','const before=bits.slice();');
  edit('assert.equal(bits[0],before);','assert.deepEqual(bits,before);');
  edit('return {accepted,rejected:', 'return {count,accepted,rejected:');
  assert.equal(source.split('result[0]=NaN;').length,3);
  return {...r,source:source.replaceAll('result[0]=NaN;', 'for(let j=0;j<count;j++)result[rows*j]=NaN;')};
}});
await import(base);

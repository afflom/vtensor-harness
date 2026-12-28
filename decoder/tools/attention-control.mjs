// Head-major reference from the previous graph implementation. The only
// common numerical function is the admitted exponential. Trial code only.
const f=Math.fround;
function check(ok,message){if(!ok)throw Error(message);}
// IEEE 754 binary16 storage. Decode by sign, biased exponent and
// significand. Conversion from binary32 rounds exactly once, ties to even.
const fraction=10,exponent=5,sign=1<<(fraction+exponent);
const unit=1<<fraction,mask=(1<<exponent)-1,bias=mask>>1;

function decodeHalf(bits){
  const e=bits>>fraction&mask,m=bits&(unit-1);
  if(e===mask)throw Error('Nonfinite binary16');
  return (bits&sign?-1:1)*(e?unit+m:m)*2**((e||1)-bias-fraction);
}
function referenceView({inputs:[state,ids],config:{groups,heads,d,visible,window}},which){
  return {count:visible,at(i,head){
    const pos=ids?ids[i]:state.position+1-visible+i;
    let j=window?pos%window:pos,row=state.tree;
    for(let n=state.span/2;n>=1;n/=2){
      if(j<n)row=row.left;
      else {row=row.right;j-=n;}
    }
    check(row.position===pos&&row[which].length===d*groups,'Missing visible state');
    const start=Math.floor(head*groups/heads)*d;
    return row[which].subarray(start,start+d);
  }};
}
const previous=({inputs:[q,keys,values],config:{d},length,kernels,target})=>{
    const result=target?.fill(0)??new Float32Array(length);
    const scale=f(1/Math.sqrt(d));
    check(q.length===length&&keys.count===values.count&&keys.count>0,'Invalid attention views');
    for(let h=0;h<length/d;h++){
      const start=h*d;
      let maximum=-Infinity,mass=0;
      for(let j=0;j<keys.count;j++){
        const k=keys.at(j,h),v=values.at(j,h);
        check(k instanceof Uint16Array&&v instanceof Uint16Array,'Invalid attention representation');
        let total=0;
        for(let i=0;i<d;i++)total+=f(q[start+i]*decodeHalf(k[i]));
        const score=f(f(total)*scale),raised=score>maximum;
        const weight=j?kernels.pivotWeight(f(-Math.abs(maximum-score))):0;
        if(raised)maximum=score;
        mass=raised?f(f(mass*weight)+1):f(mass+weight);
        for(let i=0;i<d;i++){
          const prior=result[start+i],sample=decodeHalf(v[i]);
          result[start+i]=raised?f(prior*weight)+sample:prior+f(sample*weight);
        }
      }
      const inverse=f(1/mass);
      for(let i=0;i<d;i++)result[start+i]*=inverse;
    }
    return result;
  };
export function control(state,ids,config,q,kernels){
  const view={inputs:[state,ids],config};
  return previous({inputs:[q,referenceView(view,'key'),referenceView(view,'value')],config,length:q.length,kernels});
}

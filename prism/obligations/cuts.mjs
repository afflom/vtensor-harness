// Recover the downward-closed advance sets available at a physical
// boundary. A consumer can cross only if all its predecessors can cross.
// The observer supplies the admitted set difference operation.
export function cuts({steps},granted,effects,difference){
  const indices=steps.map((s,i)=>{
    if(s.step!==i||s.args.some(a=>a.step!==undefined&&!(Number.isSafeInteger(a.step)&&a.step>=0&&a.step<i)))
      throw Error('Noncausal advance graph');
    return i;
  });
  const given=new Set(granted);
  if(given.size!==granted.length||granted.some(i=>!indices.includes(i)))throw Error('Unknown grant');
  if([...effects].some(i=>!indices.includes(i)))throw Error('Unknown effect');
  const domains=[[]];
  for(const {step,args} of steps){
    if(given.has(step)||!effects.has(step))continue;
    const deps=args.map(a=>a.step);
    if(deps.some(d=>d===undefined))continue; // external port still needed
    const next=[];
    for(const ready of domains){
      if(!difference(deps,[...given,...ready]).length)next.push([...ready,step]);
    }
    for(const cut of next)domains.push(cut);
  }
  return domains.map(advance=>({advance,remaining:difference(indices,[...given,...advance])}));
}

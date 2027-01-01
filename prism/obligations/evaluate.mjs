// Bind a certified support to executable host primitives. Capture the
// dependencies once, before any physical extent or measurement is supplied.
// The returned program owns its instructions, never an invocation's values.
import {lowerSupport} from './support.mjs';

export function evaluator(program,operations){
  const n=program.manifest.lifetimes.length-program.manifest.steps.length;
  const slots=Array.from({length:n},(_,i)=>'s'+i);
  const index=x=>Number(x.slice(1));
  const code=[];
  const bind=Object.fromEntries(Object.entries(operations).map(([name,run])=>{
    if(typeof run!=='function')throw Error('Unbound support primitive');
    return [name,(...args)=>{
      code.push({run,ports:args.map(index)});
      return name;
    }];
  }));
  const roots=lowerSupport(program,slots,bind).outputs.map(index);
  return (...values)=>{
    if(values.length!==n)throw Error('Wrong support input count');
    const read=i=>values[i];
    for(const {run,ports} of code)values.push(run(...ports.map(read)));
    return roots.map(read);
  };
}

// Specialize the invariant part of the row graph. Only the finite codec
// domain is expanded. Column count, block order and output pitch stay live.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {identity,capabilityGuest,missing} from '../../src/prism/intent.mjs';
import {verify} from '../../tools/frontier/verify.mjs';
import {writeRecord} from '../../tools/qualify-flows.mjs';
import release from '../../prism/lanes/numerical.json' with {type:'json'};

const read=file=>readFileSync(file,'utf8');
const sha=s=>createHash('sha256').update(s).digest('hex');
function once(text,match,replace){
  assert.equal(text.split(match).length,2,'producer boundary '+match);
  return text.replace(match,()=>replace);
}
function region(text,from,to){
  const i=text.indexOf(from),j=text.indexOf(to,i+from.length);
  assert(i>=0&&j>i,'unresolved dependency boundary');
  return text.slice(i,j);
}
// Classify the free inputs of a proposed producer. Only the reviewed
// expression forms below may be moved, and only to the same block scope.
// The model's capability guest decides whether all required names are bound.
export function closed(expression,scope,roots){
  const names=new Set(expression.match(/[A-Za-z_][A-Za-z_0-9]*/g));
  const dependencies=roots.filter(n=>names.has(n));
  assert(dependencies.length>0);
  assert.deepEqual(missing(dependencies,scope,scope),[],'producer depends on a private column');
  return dependencies;
}
function derive(host,source,groups){
  const columns=Array.from({length:groups},(_,i)=>i);
  const emit=fn=>columns.map(fn).join('\n');
  if(host==='linux'){
    const loop=region(source,'        for ((w, factor), lanes)','        let mut sums');
    const start='    for (y, x) in row.iter_mut().zip(inputs) {';
    const body=loop.slice(loop.indexOf('{')+1,loop.lastIndexOf('}'));
    // The verified group array is already produced before apply. Take
    // each pair once outside the private integer reductions.
    const producer=region(loop,'groups.iter()', '.zip(');
    const dependencies=closed(producer,['groups'],['groups','inputs','a','x','y','lanes']);
    const bind=emit(i=>'    let (w'+i+', f'+i+') = &groups['+i+'];');
    const use=emit(i=>'        { let (w, factor, lanes) = (w'+i+', f'+i+', &a.codes['+i+']);'+body+'}');
    return {dependencies,output:once(once(source,loop,use+'\n'),start,
      '    const _: () = assert!(SUMS == '+groups+');\n'+bind+'\n'+start)};
  }
  assert.equal(host,'browser');
  const term=region(source,'#[inline(always)]\nunsafe fn term','// SAFETY: a publisher');
  const invariant=region(term,'        let ids =','        let p =');
  const varying=region(term,'        let p =','\n    }\n    let n');
  const init=region(term,'    let mut total','    for g');
  const finish=term.slice(term.indexOf('    let n'),term.lastIndexOf('}')).trimEnd();
  const factor='i16x8_splat(w.factors[g] as i16)';
  const branch=region(source,'            for (sum, &x)','\n        }\n        for j');
  const dependencies=closed(invariant+factor,['g','alphabet','w'],['w','a','alphabet','g','x','sum','total','input']);
  const bind=emit(i=>'let group'+i+' = {let g = '+i+';\n'+invariant+' (lo,hi,'+factor+') };');
  const use=emit(i=>'{let g = '+i+';let (lo,hi,factor) = group'+i+';\n'+once(varying,factor,'factor')+'}');
  const apply=once(branch,'term(&*p, &*x.add(k), alphabet)',
    '{let a = &*x.add(k);\n'+init+use+'\n'+finish+'}');
  // A publisher must finish writing the complete rank block before
  // any consumer loads it. This binding stays inside the existing k loop.
  return {dependencies,output:once(once(source,term,''),branch,
    'const _: () = assert!(rows::SUMS == '+groups+');\nlet w = &*p;\n'+bind+'\n'+apply)};
}
export function lower(host,source,groups,prior){
  assert(Object.hasOwn(release,host)&&['linux','browser'].includes(host));
  assert.deepEqual(prior,release[host]);
  const path=host==='linux'?'native/packed.rs':'tools/browser-ranks.rs';
  assert.equal(sha(source),sha(read(path)),'unadmitted row provider');
  assert(Number.isSafeInteger(groups)&&groups>0);
  const {output,dependencies}=derive(host,source,groups);
  const obligations=['coefficient-view','ready-columns','private-fold','ordered-finish'];
  const contract={receipt:verify('prism/frontier'),model:capabilityGuest.modelKappa,groups,
    obligations,domain:identity(read('prism/products/rows.rs'))};
  return {output,proof:{input:prior.output,source:sha(source),output:sha(output),dependencies,contract}};
}
if(import.meta.main){
  const [host,dir,width,prior,out]=process.argv.slice(2);
  const file=join(dir,host==='linux'?'packed.rs':'ranks.rs');
  const result=lower(host,read(file),Number(width),JSON.parse(read(prior)));
  writeFileSync(file,result.output);
  writeRecord(out,result.proof);
}

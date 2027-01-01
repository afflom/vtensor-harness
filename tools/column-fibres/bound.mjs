// Lift separating differences from the actual decoder to necessary
// activation zeros. The conclusion concerns a fixed byte projection
// chosen before observing any of the weight values.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {proofProgram} from '../../prism/obligations/resolution.mjs';
import {support} from '../../prism/obligations/support.mjs';
import {evaluator} from '../../prism/obligations/evaluate.mjs';

const count=n=>Number.isSafeInteger(n)&&n>=0;
export function decode(text){
  const images=[];
  let image;
  for(const line of text.trim().split('\n')){
    const [name,...args]=line.split(' ');
    if(args.length===3){
      const [size,start,lanes]=args.map(Number);
      assert([size,start,lanes].every(count)&&size>start&&lanes>0);
      image={name,size,start,lanes,bytes:Array.from({length:size-start},()=>[])};
      images.push(image);
    }else{
      assert.equal(args.length,5);
      const [pos,k,change,other,seed,d]=[name,...args].map(Number);
      const inside=n=>count(n)&&image.start<=n&&n<image.size;
      assert(inside(pos)&&inside(other)&&count(k)&&k<image.lanes);
      assert(count(change)&&change>0&&count(seed)&&Number.isSafeInteger(d)&&d!==0);
      const row=image.bytes[pos-image.start];
      assert(!row.includes(k));
      row.push(k);
    }
  }
  assert(images.length>0);
  return images;
}

// Failure to witness a lane supplies no evidence of independence. Each
// omitted byte needs every lane witnessed for that byte to be inactive.
// Retain all outstanding premises even when their proof forms coincide.
export function packing(image,levels){
  const {name,size,start,lanes,bytes}=image;
  assert.equal(lanes,levels.block);
  assert.equal(bytes.length,size-start);
  const claims=Array.from({length:lanes},(_,i)=>({claim:'absent '+i,law:null,deps:null}));
  for(const [i,deps] of bytes.entries()){
    assert(deps.every(i=>count(i)&&i<lanes));
    assert(deps.length>0,'unwitnessed encoded byte');
    claims.push({claim:'omit '+(start+i),law:'necessary isolated lane zeros',deps});
  }
  const {plan}=proofProgram(claims)(new Map());
  const counts={},loads={};
  const domains=Object.entries(levels).sort((a,b)=>b[1]-a[1]);
  for(const [key,width] of domains){
    assert(count(width)&&width>0&&lanes%width===0);
    counts[key]=0;
    loads[key]=new Array(lanes/width).fill(0);
  }
  for(const [i,deps] of bytes.entries()){
    const need=new Set(plan.supports[plan.references[lanes+i]]);
    assert.deepEqual(need,new Set(deps));
    // A byte can disappear only if a whole witnessed interval is absent.
    // Charge all such intervals at the coarsest observed resolution. This
    // may overcount omissions, which is safe for an upper bound.
    const covered=domains.some(([key,width])=>{
      const bins=new Map();
      for(const lane of need){
        const pos=Math.floor(lane/width);
        bins.set(pos,(bins.get(pos)??0)+1);
      }
      const full=[...bins].filter(([,n])=>n===width);
      if(!full.length)return false;
      for(const [j] of full)loads[key][j]++;
      counts[key]++;
      return true;
    });
    assert(covered);
  }
  return {name,size,start,counts,program:plan.program,
    pressure:Object.fromEntries(domains.map(([key])=>[key,Math.max(...loads[key])]))};
}

export function certify(text,levels){
  const images=decode(text).map(image=>packing(image,levels));
  assert.deepEqual(images.map(i=>i.name),['Indexed','Explicit']);
  assert(images.every(x=>x.start===images[0].start));
  const operators={product:{args:['units','bytesPerUnit'],result:'bytes',pure:true},
    add:{args:['bytes','bytes'],result:'bytes',pure:true}};
  const inputs={},expressions={},pressure={};
  let root;
  for(const key of Object.keys(levels)){
    pressure[key]=Math.max(...images.map(i=>i.pressure[key]));
    inputs[key+'Units']='units';
    inputs[key+'Pressure']='bytesPerUnit';
    expressions[key]=['product',key+'Units',key+'Pressure'];
    if(root){
      expressions[key+'Total']=['add',root,key];
      root=key+'Total';
    }else root=key;
  }
  const program=support({inputs,operators,expressions,roots:[root]});
  return {images,witnesses:identity(text),law:program.key,program,pressure};
}
export function bound(text,summary){
  const levels=Object.fromEntries(Object.entries(summary).map(([key,v])=>[key,v.width]));
  const {program,pressure,images,witnesses,law}=certify(text,levels);
  const charges={},parameters=[];
  for(const [key,{width,absent}] of Object.entries(summary)){
    const units=absent/width;
    assert(count(units));
    charges[key]={units,pressure:pressure[key]};
    parameters.push(units,pressure[key]);
  }
  const [upperBytes]=evaluator(program,{product:(a,b)=>a*b,add:(a,b)=>a+b})(...parameters);
  assert(count(upperBytes));
  return {witnesses,images,charges,law,upperBytes};
}

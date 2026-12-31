// Replay the portable derivation without Python, the lifter or the compiler.
// This checks binding and coverage. It does not interpret unknown user operations.
import assert from 'node:assert/strict';
import {createReadStream,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {createInterface} from 'node:readline';
const harness=resolve(process.env.HARNESS||'../..');
const {kappa}=await import(join(harness,'node_modules/prism-code/src/blake3.mjs'));
const {canonicalJson}=await import(join(harness,'node_modules/prism-code/src/archive.mjs'));
const [receipt,stream]=process.argv.slice(2);
const programs=Object.values(JSON.parse(readFileSync(receipt)).programs);
const images=new Map(programs.map(p=>[p.image,p]));
assert.equal(images.size,programs.length);
const definitions=new Map(),unique=new Set();
const digest=()=>createHash('sha256');
const hash=x=>digest().update(JSON.stringify(x)).digest('hex');
async function* records(){
  for await(const line of createInterface({input:createReadStream(stream),crlfDelay:Infinity}))
    yield JSON.parse(line);
}
for await(const [image,type,rows] of records()){
  assert(images.has(image));
  if(type==='binding')continue;
  assert.equal(type,'definitions');
  assert(!definitions.has(image));
  const program=images.get(image);
  assert.equal(rows.length,program.transformations.terms);
  const ids=rows.map(([key,law])=>{
    assert.equal(kappa(Buffer.from(canonicalJson(law))),key);
    unique.add(key);
    return key;
  });
  assert.equal(new Set(ids).size,ids.length);
  // Python's archive hashes dictionary keys in sorted order.
  assert.equal(hash([program.machine,ids]),program.transformations.domain);
  definitions.set(image,rows);
}
assert.equal(definitions.size,images.size);
let current=null,region,index,origin,substitutions,hits,usage,proofs,total=0;
for await(const [image,type,item] of records()){
  if(current===null){
    assert(images.has(image));
    current=image;
    index=0;
    region=null;
  }
  assert.equal(current,image);
  const program=images.get(image);
  if(type==='definitions'){
    assert.equal(index,program.regions.length);
    assert.equal(region,null);
    images.delete(image);
    current=null;
    continue;
  }
  if(!region){
    region=program.regions[index++];
    origin=digest();
    substitutions=digest();
    hits=new Map();
    usage={words:0,steps:0};
    proofs=new Map();
    for(const [i,...claim] of region.continuity.conditions){
      if(!proofs.has(i))proofs.set(i,[]);
      proofs.get(i).push(claim);
    }
  }
  const [pc,word,key,values]=item;
  const bytes=Buffer.alloc(Uint32Array.BYTES_PER_ELEMENT);
  assert.equal(pc,region.start+usage.words*bytes.length);
  bytes.writeUInt32LE(word);
  origin.update(bytes);
  substitutions.update(JSON.stringify(item)+'\n');
  const [,[,ops,overlap]]=definitions.get(image)[key];
  const params=[];
  const occurrences=[];
  for(const [op,out,args] of ops){
    for(const ref of [out,...args]){
      if(ref===null||typeof ref==='string')continue;
      const [space,width,n,port]=ref;
      assert(Number.isSafeInteger(n)&&n>=0&&n<=params.length);
      const value=[space,BigInt(values[n]),width];
      if(port!==null){
        const [domain,at,size]=program.machine.ports[port];
        assert.deepEqual([domain,BigInt(at),size],value);
      }
      if(n<params.length){
        assert.deepEqual(params[n],value);
        continue;
      }
      if(space==='register'||space==='unique'){
        for(const [j,[prior,offset,size]] of params.entries()){
          const delta=value[1]-offset;
          if(prior===space&&delta<BigInt(size)&&-delta<BigInt(width))
            occurrences.push([j,n,Number(delta)]);
        }
      }
      params.push(value);
    }
    if(op==='LOAD'||op==='STORE'){
      usage[op]=(usage[op]||0)+1;
      usage[op+' bytes']=(usage[op+' bytes']||0)+(op==='LOAD'?out:args[1])[1];
    }
    if(op==='CALLOTHER')usage.external=(usage.external||0)+1;
  }
  assert.equal(params.length,values.length);
  assert.deepEqual(occurrences,overlap);
  for(const [reason,a,width,step,store] of proofs.get(usage.words)||[]){
    if(reason==='callee')assert(ops.some(([op])=>op==='CALL'||op==='CALLIND'));
    else if(reason==='external')assert(ops.some(([op,,args])=>op==='CALLOTHER'&&args[0]===a));
    else {
      const [op,out,args]=ops[step];
      assert.equal(op,reason==='reload'?'LOAD':'STORE');
      assert.equal((out||args[1])[1],reason==='alias'?store:width);
    }
  }
  hits.set(key,(hits.get(key)||0)+1);
  usage.steps+=ops.length;
  usage.words++;
  total++;
  if(usage.words===region.words){
    assert.equal(origin.digest('hex'),region.code);
    assert.equal(substitutions.digest('hex'),region.effects.bindings);
    assert.deepEqual(usage,region.effects.uses);
    const counts=[...hits].sort(([a],[b])=>a-b).map(([i,n])=>[definitions.get(image)[i][0],n]);
    assert.equal(hash(counts),region.effects.definitions);
    region=null;
  }
}
assert.equal(images.size,0);
console.log('Reconstructed',total,'linked words from',unique.size,'distinct transformation shapes');

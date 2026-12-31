// Assemble without the reference image. Independently check the emitted words and effects.
// This checks binding and coverage. It does not interpret unknown user operations.
import assert from 'node:assert/strict';
import {createReadStream,readFileSync,writeFileSync,mkdtempSync,rmSync,copyFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {physicalFrame} from './physical-frame.mjs';
import {dirname,join,resolve} from 'node:path';
import {createInterface} from 'node:readline';
const harness=resolve(process.env.HARNESS||'../..');
const {kappa}=await import(join(harness,'node_modules/prism-code/src/blake3.mjs'));
const {canonicalJson}=await import(join(harness,'node_modules/prism-code/src/archive.mjs'));
const [receipt,source,destination]=process.argv.slice(2);
const scratch=mkdtempSync(join(tmpdir(),'prism-emission-'));
try {
const stream=join(scratch,'projection.ndjson');
copyFileSync(source,stream);
const read=file=>JSON.parse(readFileSync(file));
const inventory=read(receipt);
const platform=read('checks/provider.json').platform;
const {artifacts,boundary,unresolved}=physicalFrame(inventory,platform);
const programs=artifacts.map(({workload})=>inventory.programs[workload]);
const images=new Map(programs.map(p=>[p.image,p]));
assert.equal(images.size,programs.length);
const definitions=new Map(),unique=new Set(),templates=new Map(),encodings=new Set();
const digest=()=>createHash('sha256');
const hash=x=>digest().update(JSON.stringify(x)).digest('hex');
async function* records(){
  for await(const line of createInterface({input:createReadStream(stream),crlfDelay:Infinity}))
    yield JSON.parse(line);
}
for await(const [image,type,rows] of records()){
  assert(images.has(image));
  if(type==='binding')continue;
  if(type==='layout'){
    const [gaps]=rows;
    assert.deepEqual(gaps.map(([,start,n])=>[start,n]),images.get(image).regions.map(r=>[r.start,r.words]));
    const p=images.get(image);
    const evidence=p.evidence?p.evidence[1]:read(join(dirname(receipt),'processor.json'));
    assert.equal(evidence.firmware,image);
    const {literalBytes,literalSha256,functions}=evidence.processor;
    const end=Math.max(...Object.values(functions).map(f=>f.address+f.instructions*Uint32Array.BYTES_PER_ELEMENT));
    const pool=Math.ceil(end/BigUint64Array.BYTES_PER_ELEMENT)*BigUint64Array.BYTES_PER_ELEMENT;
    const executable=p.mappings.filter(m=>m[2].includes('E'));
    assert.equal(executable.length,1);
    const [[start,size]]=executable;
    let prior=start,covered=false;
    for(const [gap,pc,n] of gaps){
      if(prior!==pc){
        assert(!covered&&prior===end&&pc===pool+literalBytes);
        const bytes=Buffer.from(gap,'base64');
        assert.equal(bytes.length,pc-prior);
        assert(bytes.subarray(0,pool-end).every(x=>x===0));
        assert.equal(digest().update(bytes.subarray(pool-end)).digest('hex'),literalSha256);
        covered=true;
      }else if(prior!==start)assert.equal(gap,'');
      prior=pc+n*Uint32Array.BYTES_PER_ELEMENT;
    }
    assert(covered&&prior===start+size);
    continue;
  }
  if(type==='encodings'){
    const ids=rows.map(([key,form])=>{
      assert.equal(kappa(Buffer.from(canonicalJson(form))),key);
      encodings.add(key);
      return key;
    });
    assert.equal(new Set(ids).size,ids.length);
    templates.set(image,rows);
    continue;
  }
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
execFileSync('python3',['-B',join(import.meta.dirname,'assemble.py'),stream,scratch],{stdio:'inherit'});
execFileSync('python3',['-B',join(import.meta.dirname,'check_emitted.py'),receipt,scratch],{stdio:'inherit'});
let words,offset,current=null,region,index,origin,substitutions,hits,usage,proofs,total=0;
for await(const [image,type,item] of records()){
  if(current===null){
    assert(images.has(image));
    current=image;
    const emitted=read(join(scratch,image+'.frames'));
    const regions=images.get(image).regions;
    assert.equal(emitted.length,regions.length);
    for(const [i,{continuity,system,retirements}] of regions.entries())
      assert.deepEqual(emitted[i],[continuity,system,retirements]);
    words=readFileSync(join(scratch,image+'.words'));
    offset=0;
    index=0;
    region=null;
  }
  assert.equal(current,image);
  const program=images.get(image);
  if(type==='layout'||type==='encodings')continue;
  if(type==='definitions'){
    assert.equal(offset,words.length);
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
      assert(Number.isSafeInteger(i)&&i>=0&&i<region.words);
      if(!proofs.has(i))proofs.set(i,[]);
      proofs.get(i).push(claim);
    }
  }
  const [pc,key,values,form]=item;
  assert.equal(templates.get(image)[form][1][0],definitions.get(image)[key][0]);
  const word=words.readUInt32LE(offset);
  offset+=Uint32Array.BYTES_PER_ELEMENT;
  const bytes=Buffer.alloc(Uint32Array.BYTES_PER_ELEMENT);
  assert.equal(pc,region.start+usage.words*bytes.length);
  bytes.writeUInt32LE(word);
  origin.update(bytes);
  substitutions.update(JSON.stringify([pc,word,key,values])+'\n');
  const [,[,ops,overlap]]=definitions.get(image)[key];
  const params=[];
  const occurrences=[];
  for(const [op,out,args] of ops){
    for(const ref of [out,...args]){
      if(ref===null||typeof ref==='string')continue;
      const [space,width,n,port]=ref;
      assert(Number.isSafeInteger(n)&&n>=0&&n<=params.length);
      assert.equal(String(BigInt(values[n])),values[n]);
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
      assert(['reload','alias','save'].includes(reason));
      const [op,out,args]=ops[step];
      assert.equal(op,reason==='reload'?'LOAD':'STORE');
      assert.equal((op==='LOAD'?out:args[1])[1],reason==='alias'?store:width);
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
if(destination){
  mkdirSync(destination);
  writeFileSync(join(destination,'frame.json'),JSON.stringify({boundary,unresolved,artifacts})+'\n',{flag:'wx'});
  for(const {image} of programs)
    writeFileSync(join(destination,image+'.elf'),readFileSync(join(scratch,image+'.elf')),{flag:'wx'});
}
console.log('Projection',boundary,'open obligations',unresolved);
console.log('Emitted',programs.length,'images,',total,'words from',unique.size,'transfer shapes and',encodings.size,'physical forms');
} finally {
  rmSync(scratch,{recursive:true,force:true});
}

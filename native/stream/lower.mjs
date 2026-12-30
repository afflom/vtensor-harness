// Discharge legality on the admitted graph before visiting the host AST.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {identity} from '../../src/prism/intent.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {indexed} from '../../bare-metal/context/system/indexed.mjs';
import decoder from '../../bare-metal/context/system/decoder.json' with {type:'json'};
import arithmetic from '../../bare-metal/context/system/arithmetic.json' with {type:'json'};
import domain from '../equations/domain.json' with {type:'json'};
import {compile} from '../equations/compiler.mjs';
import linux from '../../prism/equations/emission.json' with {type:'json'};
import browser from '../../prism/equations/browser.json' with {type:'json'};

const sha=b=>createHash('sha256').update(b).digest('hex');
export function prove(program=domain,receipt=decoder.admission){
  const {contract}=compile(program);
  const {modelKappa,...model}=receipt.prismModel;
  assert(receipt.complete&&receipt.semanticValid&&!receipt.contradictions.length);
  assert.equal(modelKappa,identity(model));
  const {indexed:relations}=model.facets.desiredState.execution;
  const {functions}=arithmetic.admission.prismModel.facets.desiredState.execution;
  function expand(term,bindings){
    if(typeof term==='string'){
      assert(Object.hasOwn(bindings,term),'unresolved lane '+term);
      return bindings[term];
    }
    const [op,...terms]=term,args=terms.map(t=>expand(t,bindings));
    if(Object.hasOwn(functions,op)){
      const {ports,result}=functions[op];
      return expand(result,Object.fromEntries(ports.map((p,i)=>[p,args[i]])));
    }
    assert(['add32','mul32'].includes(op));
    return [op.slice(0,-2),...args];
  }
  const rows=program.delta.find(([op])=>op==='rows')[1];
  const [first,barrier,last,project]=rows;
  assert.equal(rows.length,4);
  assert.deepEqual([first.slice(0,2),last.slice(0,2)],[['map','state'],['map','state']]);
  assert.equal(barrier[0],'let');
  assert.equal(project[0],'project');
  // Only these exact consumers may observe intermediate and final rows.
  const uses=node=>Array.isArray(node)?node[0]==='exact'?[node]:node.slice(1).flatMap(uses):node==='state'?[node]:[];
  assert.deepEqual([uses(barrier[2]),uses(project[1])],[[['exact','state','keys']],[['exact','state','queries']]]);
  const laws=['broadcast','diagonal'].map(name=>{
    const def=relations[name];
    const [element,key,decay,scalar]=def.ports.map(([p])=>p);
    const intermediate=expand(first[2],{element,decay});
    const result=expand(last[2],{element:intermediate,key,[barrier[1]]:scalar});
    const check=d=>indexed(d,['f32'],kappa).identity;
    const law=check(def);
    assert.equal(check({...def,result}),law);
    return law;
  });
  assert.equal(contract.program,compile().contract.program);
  return {modelKappa,laws,program:contract.program,barrier:identity(barrier[2])};
}
if(import.meta.main){
  const [src,path,prior]=process.argv.slice(2);
  const proof=JSON.parse(readFileSync(prior));
  const parent=linux.validation.prismModel.facets.desiredState.execution.schedule.equations;
  assert.deepEqual(proof,proof.adapter.host==='linux'?parent:browser.equations);
  const digest=file=>sha(readFileSync(join(src,file)));
  const input=digest('ops.rs');
  assert.equal(input,proof.adapter.output);
  for(const [file,sum] of Object.entries(proof.contract.primitives))assert.equal(digest(file),sum);
  const contract=prove();
  const tmp=mkdtempSync(join(tmpdir(),'prism-stream-'));
  try{
    execFileSync('cargo',['run','--locked','--quiet','--manifest-path',resolve(import.meta.dirname,'Cargo.toml'),
      '--target-dir',tmp,'--',resolve(src)],{stdio:'inherit'});
  }finally{rmSync(tmp,{recursive:true,force:true});}
  writeFileSync(path,JSON.stringify({input,output:digest('ops.rs'),reducer:digest('radix.rs'),contract},null,2)+'\n');
}

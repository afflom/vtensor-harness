// Bind an independently replayable refinement to the existing physical seal.
// The observation program reconstructs that parent before invoking this step.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';

export async function custody({directory,mode,seal,firmware,platform,kappa,hash,issue,prepareCheck,consoleCall}){
  const bytes=name=>readFileSync(join(directory,name));
  const record=JSON.parse(bytes('custody.json'));
  const {contract}=record;
  assert.equal(contract.elf,firmware);
  const steps=[];
  function bind(id,evidence,...requires){
    const payloadKappa=hash({platform,firmware,evidence});
    steps.push({id,payloadKappa,requires});
    return id;
  }
  const origin=bind('physical',seal);
  const sites=bind('allocator.sites',contract,origin);
  const issued=existsSync(join(directory,'directory.json'));
  assert.equal(issued,Object.hasOwn(contract,'directory'));
  if(issued){
    assert.deepEqual(contract.directory,JSON.parse(bytes('directory.json')));
    assert.deepEqual(contract.loads,contract.directory.references.map(([pc])=>pc+Uint32Array.BYTES_PER_ELEMENT));
    assert.deepEqual(Object.keys(record.lookups).sort(),['declined','split']);
    assert(record.lookups.split.length);
  }
  const partition=bind('allocator.parity',kappa(readFileSync('tests/Custody.lean')),sites);
  const branches=['declined','split'].map(name=>{
    const trial=record[name];
    const dynamic={};
    if(issued){
      dynamic.lookups=record.lookups[name];
      let prior;
      for(const row of dynamic.lookups){
        const [pc,bucket,count]=row;
        assert.equal(row.length,3);
        assert(row.every(Number.isSafeInteger));
        assert(contract.loads.includes(pc)&&bucket>=0&&count>0);
        assert(bucket<contract.directory.bytes/contract.directory.width);
        assert(!prior||prior[0]<pc||(prior[0]===pc&&prior[1]<bucket));
        prior=row;
      }
    }
    const capture=bind(name+'.capture',{...dynamic,events:kappa(bytes('custody-'+name+'.xz')),
      console:kappa(bytes('custody-'+name+'.log'))},sites);
    const owners=bind(name+'.owners',{requests:trial.requests,inline:trial.inline,
      retirements:trial.retirements,acquired:trial.acquired},capture,partition);
    const grant=bind(name+'.grant',trial.marks.admission,owners);
    const leases=bind(name+'.leases',trial.leases,capture,grant);
    const simultaneous=bind(name+'.simultaneous',trial.tight,owners,leases);
    const result=bind(name+'.outcome',trial,simultaneous,grant);
    return bind(name+'.settled',trial.final,result,leases);
  });
  bind('custody',kappa(bytes('custody.json')),...branches);
  const plan={action:'create',initialCredits:steps.filter(s=>!s.requires.length).length,steps};
  if(mode==='--custody-plan'){
    console.log(JSON.stringify(plan));
    return;
  }
  const path=join(directory,'custody-flow.json');
  if(mode==='--issue')writeFileSync(path,JSON.stringify(await issue(plan),null,2)+'\n',{flag:'wx'});
  const proof=JSON.parse(readFileSync(path));
  const verify=prepareCheck(proof);
  const address=verify(plan);
  if(mode==='--verify')for(const {checkpoint} of [...(proof.prior??[]),proof]){
    const result=await consoleCall('prism_flow_verify',{flowRun:checkpoint});
    assert.equal(result.verified,true);
    assert.deepEqual(result.contradictions,[]);
  }
  for(const [i,s] of steps.entries()){
    const edits=[{...s,payloadKappa:hash({missing:s.id})},...s.requires.map((_,j)=>
      ({...s,requires:s.requires.toSpliced(j,1)}))];
    for(const replacement of edits)
      assert.throws(()=>verify({...plan,steps:steps.with(i,replacement)}),{code:'ERR_ASSERTION'});
  }
  console.log('Verified physical custody',steps.length,'at',address);
}

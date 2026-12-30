// Alter physical grants independently of the Console completeness witness.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {entry} from '../system/entry.mjs';
const receipt=JSON.parse(readFileSync('system/board.json')).admission;
const original=receipt.prismModel.facets.desiredState.execution;
const generate=entry;
const baseline=generate(original);
const changes=[
  (_,x)=>x.observations.timer='wall',
  (_,x)=>x.observations.facts.instant[2]=[],
  (_,x)=>x.observations.facts.rate[1]='CNTVCT_EL0',
  (_,x)=>x.observations.facts.pending[2]=['delivered'],
  (_,x)=>x.observations.facts.pending[2]=['pending'],
  (_,x)=>x.observations.facts.queue[1]='stores',
  (_,x)=>x.observations.facts.ready[2]=['undefined'],
  (_,x)=>x.observations.facts.ready[2]=['delivered','delivered'],
  (_,x)=>x.observations.facts.shared[1]='context',
  (_,x)=>x.observations.facts.returned=['return','ICC_EOIR1_EL1',['delivered']],
  (_,x)=>x.observations.facts.accessible[2]=['safe'],
  (_,x)=>x.observations.facts.listening[2]=['enabled'],
  (_,x)=>x.observations.facts.receiving[2]=['priority'],
  (_,x)=>x.observations.facts.priority[2]=['accessible'],
  (_,x)=>x.observations.facts.active[2]=['combined'],
  (_,x)=>x.observations.facts.safe[2]=[],
  (_,x)=>x.observations.facts.notified[1]='distributor',
  (_,x)=>x.observations.demands.complete[0]='board',
  (_,x)=>x.observations.demands.complete[1]='retired',
  (_,x)=>x.observations.demands.dma[1]='shared',
  (_,x)=>x.observations.interface.ICC_CTLR_EL1[1]=1,
  (_,x)=>x.irq.route=x.irq.clear,
  (_,x)=>x.irq.routing.group=['config'],
  (_,x)=>x.irq.routing.clear=['route'],
  (_,x)=>x.irq.routing.config=['enable'],
  (_,x)=>x.irq.banks.clear=x.irq.banks.group,
  (_,x)=>x.irq.redistributor.frames.reverse(),
  (_,x)=>x.irq.distributor.busy=0,
  (_,x)=>x.irq.doorbell=x.irq.signals,
  (_,x)=>x.irq.doorbell=-1,
  p=>p.environment.level='EL0',
  p=>p.specifications.pop(),
  p=>p.environment.translation='paged',
  p=>p.volatile.unshift(0),
  p=>p.volatile=[1],
  p=>p.volatile.push(18),
  p=>p.volatile.push(p.volatile[0]),
  p=>p.entries.primary.target='prism_worker',
  p=>p.entries.primary.requires=p.entries.primary.requires.filter(x=>x!=='serial'),
  p=>p.entries.secondary.requires.push('initial'),
  p=>p.entries.secondary.stack='linked',
  p=>p.entries.secondary.arguments=[],
  p=>p.entries.secondary.requires=[],
  p=>p.entries.primary.asm='opaque',
  p=>p.relations.initial.push('serial'),
  p=>p.relations.serial=[],
  p=>p.relations.vector.push('hidden'),
  p=>p.capabilities.initial.owner='secondary',
  p=>p.capabilities.context.stackOffset++,
  p=>p.capabilities.context.access='modify',
  p=>p.capabilities.vector.visibility='none',
  p=>p.capabilities.vector.field.reverse(),
  p=>p.capabilities.affinity.fields.pop(),
  p=>p.capabilities.power.conduit='smc',
  p=>p.capabilities.power.services.on[2].reverse(),
  p=>p.capabilities.power.services.on[3]='observed',
  p=>p.ports.transmit[1]='empty',
  p=>p.ports.receive[0]='write',
  p=>p.capabilities.serial.data=4,
  (p,x)=>x.uart.flags=x.uart.format,
  (p,x)=>x.uart.base+=1,
  (p,x)=>x.uart.base=x.memory.ram
];
for(const change of changes) {
  const x=structuredClone(original);
  change(x.processor,x);
  assert.throws(()=>generate(x),String(change));
}
const renamed=structuredClone(original);
renamed.processor.entries.primary.requires.reverse();
const {facts}=renamed.observations;
facts.receiving[2].reverse();
facts.renamed=facts.active;
delete facts.active;
facts.combined[2]=facts.priority[2]=['renamed'];
renamed.observations.facts=Object.fromEntries(Object.entries(facts).reverse());
assert.equal(generate(renamed),baseline);
renamed.processor.volatile.reverse();
assert.notEqual(generate(renamed),baseline);
// Resolve the least sufficient grant from the actual live temporaries.
// Reverse the available names to expose accidental ABI substitutions.
const available=renamed.processor.volatile;
let grant;
for(let n=0;n<=available.length;n++) {
  renamed.processor.volatile=available.slice(0,n);
  try {
    generate(renamed);
    grant=renamed.processor.volatile;
    break;
  } catch(e) {
    if(e.message!=='insufficient scratch registers')throw e;
  }
}
assert.ok(grant&&grant.length<available.length);
const {modelKappa:old,...candidate}=structuredClone(receipt.prismModel);
candidate.facets.desiredState.execution.processor.volatile=grant;
// A separately assigned signal line must change both the local setup and
// the pending operation. No other source can claim this private interrupt.
const irq=candidate.facets.desiredState.execution.irq;
irq.doorbell=irq.signals-1-irq.doorbell;
assert.notEqual(irq.doorbell,original.irq.doorbell);
candidate.uri+='-scratch';
candidate.facets.api.uri=candidate.uri;
candidate.facets.desiredState.identity.name+='-scratch';
candidate.title+=' with independent register and notification grants';
if(process.argv[2]==='--derive') {
  console.log(JSON.stringify(candidate,null,2));
} else {
  if(process.argv[2]) {
    const {runtimeCompiler}=await import('../system/contract.mjs');
    const {admit}=await runtimeCompiler(process.env.HARNESS);
    const proof=JSON.parse(readFileSync(process.argv[2]));
    const {modelKappa,...record}=proof.admission.prismModel;
    assert.deepEqual(record,candidate);
    assert.notEqual(admit(proof).modelKappa,old);
  }
  console.log('Refused',changes.length,'invalid processor contracts. Minimum scratch grant:',grant);
}

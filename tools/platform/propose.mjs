// A proposal is a typed composition of registered operations. Console
// validates the actual OPL projection, emits its guest and sees a negative
// graph vector. Evidence is independently supplied by the receiving host.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {bindLifecycle,executionScope} from '../../src/prism/execution.mjs';
import {propose} from '../../prism/obligations/proposal.mjs';
import {consoleCall} from '../qualify-flows.mjs';

const bits=Uint32Array.BYTES_PER_ELEMENT*8;
const mask=n=>-1>>>(bits-Math.min(n,bits));
function unclosed({modelKappa,...body}){
  const model=structuredClone(body);
  model.facets.opl.objects.pop();
  return model;
}
function vectors({model,ports},wasm){
  const x=mask(ports.length)|0;
  return model.facets.uml.transitions.map(({from,event})=>({
    state:wasm.umlStateIndex[from],event,x,y:event==='deny'?x&~1:x
  }));
}
const early=wasm=>({state:wasm.umlStateIndex.Planned,event:'settle',x:1,y:0});

export async function compile(request,contract,call=consoleCall){
  const p=propose(request,contract);
  const prismModel=p.model;
  const validate=model=>call('prism_model_graph',{action:'validate_completeness',prismModel:model});
  const validation=await validate(prismModel);
  assert(validation.complete&&validation.semanticValid&&validation.validatedOriginalInput);
  const broken=await validate(unclosed(prismModel));
  assert(!broken.complete&&!broken.semanticValid);
  const wasm=await call('prism_compile',{action:'compile_wasm',prismModel});
  assert(wasm.compiled&&wasm.conforms&&wasm.modelKappa===prismModel.modelKappa);
  const run=vector=>call('prism_run_app',{prismModel,...vector});
  const runs=[];
  for(const v of vectors(p,wasm))runs.push(await run(v));
  const receipt={validation,wasm,runs,premature:await run(early(wasm)),broken};
  bind(request,contract,receipt);
  return receipt;
}

export function bind(request,contract,receipt){
  const p=propose(request,contract);
  const {model,defs,ports}=p;
  const {validation:v,broken:b,wasm:w,runs,premature}=receipt;
  assert.deepEqual(v.prismModel,model);
  assert(v.validatedOriginalInput&&!v.templateGenerated&&v.structuralComplete&&v.ok);
  assert(v.semanticChecks.oplLinksClosed&&Object.values(v.semanticChecks).every(x=>x===true));
  assert(!b.complete&&!b.semanticValid&&!b.semanticChecks.oplLinksClosed&&b.structuralComplete);
  assert.equal(b.facetBitmask,v.facetBitmask);
  assert.deepEqual(b.contradictions.map(x=>x.code),['OPL_DANGLING_LINK_ENDPOINT']);
  assert.equal(b.modelKappa,identity(unclosed(model)));
  assert(w.compiled&&w.conforms&&!w.refused);
  const bound=bindLifecycle({...receipt,prismModel:model});
  const {guest,states,events}=bound;
  assert.equal(guest.facet_bitmask(),model.facetBitmask);
  for(const kind of ['object','process','link'])
    assert.equal(guest['opl_'+kind+'_count'](),model.facets.opl[kind==='process'?'processes':kind+'s'].length);
  const tests=vectors(p,w);
  assert.equal(runs.length,tests.length);
  for(const [i,vector] of [...tests,early(w)].entries()){
    const r=i===runs.length?premature:runs[i];
    const {x,y,state,event}=vector;
    assert.equal(r.status,'executed');
    assert.equal(r.modelKappa,model.modelKappa);
    assert.equal(r.wasmBlake3,w.blake3);
    const next=guest.uml_step(state,events[event]);
    assert.deepEqual(r.executionResult,{x,y,state,event:events[event],nextState:next,
      ...next<0?{}:{nextStateName:model.facets.uml.states[next]},kappaEval:x&~y});
    assert.equal(guest.kappa_eval(x,y),x&~y);
  }
  assert.equal(premature.executionResult.nextState,-1);
  // The UML transition and the capability word must agree. A valid UML
  // edge alone cannot authorize execution. Check every word of the demand.
  return evidence=>{
    const {plan,missing}=resolve(p,evidence);
    const lifecycle=executionScope(bound);
    lifecycle.step('bind');
    lifecycle.step('plan');
    let denied=false;
    for(let i=0;i<ports.length;i+=bits){
      const word=ports.slice(i,i+bits);
      const required=mask(word.length)|0;
      const granted=word.reduce((m,k,j)=>evidence.has(k)?m|(1<<j):m,0);
      const absent=guest.kappa_eval(required,granted);
      assert.equal(absent,required&~granted);
      denied||=absent!==0;
    }
    assert.equal(denied,!!missing.length);
    lifecycle.step(denied?'deny':'admit');
    assert.equal(states[lifecycle.state],denied?states.Rejected:states.Running);
    return {admitted:!denied,missing,model:model.modelKappa,wasm:w.blake3,
      terms:plan.terms,program:plan.program,scope:model.facets.desiredState.proposal.outcome,
      steps:defs.map(({deps},i)=>['p'+i,(deps??[]).map(j=>'p'+j),plan.terms[i]])};
  };
}

function resolve(p,evidence){
  const plan=p.resolve(evidence);
  assert.equal(plan.order.length,p.defs.length);
  const missing=plan.residual.filter(i=>i<p.ports.length).map(i=>p.ports[i]);
  assert.equal(!!missing.length,!!plan.residual.length);
  return {plan,missing};
}

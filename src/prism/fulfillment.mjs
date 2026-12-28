import {executionScope} from './execution.mjs';
import {fulfillment} from './schedule.mjs';
import {identity} from './intent.mjs';

// Only a trusted verifier can establish the declared obligation. A caller's
// text is data. It never supplies executable predicates or a commit signal.
export function outcomeContract(request) {
  const format=request.response_format;
  if(format?.type==='json_object' && format.schema==null && format.json_schema==null) {
    return {
      scope:'json_object',
      // Track only the top-level boundary as deltas arrive. Parse at most
      // once per object. Quoted braces and escapes can straddle frames.
      detector:()=>{
        let depth=0,quoted=false,escape=false,closed=false,valid=false;
        return (text,part)=>{
          for(const c of part){
            if(closed){if(!/[ \t\r\n]/.test(c))valid=false;continue;}
            if(escape){escape=false;continue;}
            if(quoted && c==='\\'){escape=true;continue;}
            if(c==='"'){quoted=!quoted;continue;}
            if(quoted)continue;
            if(c==='{')depth++;
            if(c==='}' && --depth===0){
              closed=true;
              try {
                const value=JSON.parse(text);
                valid=value!==null && typeof value==='object' && !Array.isArray(value);
              } catch {valid=false;}
            }
          }
          return valid;
        };
      },
      verify:(_text,candidate,reason)=>candidate && reason==='stop'
    };
  }
  // The host may constrain other formats. Stream delivery alone cannot
  // prove a schema, a code test or an open-ended answer correct.
  return {scope:'delivery'};
}

export function answer(contract) {
  let {scope,verify}=contract;
  let evidence;
  const candidate=contract.detector?.()??contract.candidate;
  const lifecycle=executionScope(fulfillment);
  lifecycle.step('bind');
  lifecycle.step('start');
  let text='',verifiedMicros=0,reopened=0,witness;
  function measure(f) {
    const start=performance.now();
    try{return f();}
    finally {verifiedMicros+=Math.ceil((performance.now()-start)*1000);}
  }
  return {
    get state(){return lifecycle.state;},
    append(part,data) {
      contract.observe?.(data);
      if(part==null||part==='')return;
      if(typeof part!=='string')throw Error('Invalid answer content');
      if(lifecycle.state==='Candidate')reopened++;
      if(lifecycle.state!=='Streaming')lifecycle.step('content');
      if(!verify&&!contract.collect)return;
      text+=part;
      if(candidate && measure(()=>candidate(text,part))===true)lifecycle.step('candidate');
    },
    complete(reason) {
      if(lifecycle.state==='Verified'||(lifecycle.state==='Completed'&&!verify))return;
      if(contract.resolve){
        const requirement=measure(()=>contract.resolve(reason,text));
        scope=requirement.scope;
        verify=requirement.verify;
        evidence=requirement.contract;
      }
      const valid=lifecycle.state==='Candidate';
      lifecycle.step('complete');
      if(!verify)return;
      let accepted=false;
      try {
        accepted=measure(()=>verify(text,valid,reason))===true;
        if(!accepted)throw Error('Unfulfilled output contract');
        witness=identity({scope,text,reason,...(evidence?{contract:evidence}:{})});
      } finally {
        lifecycle.step(accepted?'verify':'reject');
        text='';
      }
    },
    finish(ok) {
      if(ok && verify)lifecycle.step('commit');
      if(!ok && lifecycle.state!=='Rejected')
        lifecycle.step(lifecycle.state==='Completed'?'reject':'cancel');
      text='';
      return Object.freeze({scope,state:lifecycle.state,reopened,
        ...(ok&&witness?{witness}:{}),modelKappa:fulfillment.modelKappa});
    },
    get verificationMicros(){return verifiedMicros;}
  };
}

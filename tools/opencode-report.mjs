// Classify a visible response without editing the recorded OpenCode text.
// A fenced array can have the right values and still violate JSON-only.
import assert from 'node:assert/strict';

export function verifyAnswers(turns) {
  const expected=[[5,7,10],[10,14,20]];
  assert.equal(turns.length,expected.length);
  const format=turns.map(({text,firstMs,totalMs},i)=>{
    assert.ok(firstMs>0 && totalMs>=firstMs);
    const block=/^\x60{3}json\r?\n([^\x60]*)\r?\n\x60{3}$/.exec(text.trim());
    const inline=/^\x60([^\x60\r\n]+)\x60$/.exec(text.trim());
    const source=block??inline;
    assert.deepEqual(JSON.parse(source?source[1]:text),expected[i]);
    if(inline)return 'inline-code';
    return block?'markdown':'json';
  });
  return {format,jsonOnly:format.every(s=>s==='json')};
}

export function assess({turns,usage}) {
  return {...verifyAnswers(turns),...verifyCosts(turns,usage)};
}

function verifyCosts(turns,usage){
  // OpenCode can send auxiliary requests before any user-visible reply.
  assert.ok(usage.length>=turns.length);
  assert.equal(usage[0].cached,0);
  assert.ok(usage.at(-1).cached>0);
  for(const u of usage){
    assert.equal(u.outcome,'ok');
    for(const n of [u.prompt,u.prefill,u.cached,u.output])assert(Number.isSafeInteger(n)&&n>=0);
    assert(Number.isFinite(u.firstVisibleSeconds));
    assert.equal(u.prompt,u.prefill+u.cached);
    assert.ok(u.output>0 && u.firstVisibleSeconds>0);
  }
  return {extraCalls:usage.length-turns.length};
}

// Delivery spans can outnumber numerical leases. Account for each physical
// inference once, regardless of how many subscribers see its output.
export function collectExecutions(packet,traces){
  for(const resource of packet.resourceSpans??[])
    for(const scope of resource.scopeSpans)
      for(const span of scope.spans)
        if(span.name==='gen_ai.inference')traces.push(span);
}

export function executions(traces){
  const seen=new Set();
  const records=[];
  for(const span of traces){
    assert.equal(span.name,'gen_ai.inference');
    assert.ok(span.traceId&&span.spanId,'Missing physical operation identity');
    const id=span.traceId+'/'+span.spanId;
    assert(!seen.has(id),'Duplicate inference receipt');
    seen.add(id);
    const fields=new Map(span.attributes.map(({key,value})=>[key,value]));
    assert.equal(fields.size,span.attributes.length,'Conflicting span attributes');
    function number(key){
      const field=fields.get(key);
      const value=field?.intValue;
      assert(value!==undefined&&/^[0-9]+$/.test(String(value))&&Number.isSafeInteger(Number(value)),key);
      return Number(value);
    }
    const key='vtensor.compute.first_visible_content_seconds';
    const field=fields.get(key);
    const firstVisibleSeconds=field?.intValue!==undefined?number(key):field?.doubleValue;
    assert(Number.isFinite(firstVisibleSeconds)&&firstVisibleSeconds>0,'Missing visible output');
    assert.equal(fields.get('prism.execution.usage_confirmed')?.boolValue,true);
    const record={outcome:fields.get('vtensor.outcome')?.stringValue,
      prompt:number('gen_ai.usage.input_tokens'),output:number('gen_ai.usage.output_tokens'),
      cached:number('vtensor.compute.cached_tokens'),prefill:number('vtensor.compute.prefill_tokens'),
      firstVisibleSeconds};
    assert.equal(record.prompt,record.cached+record.prefill,'Incomplete input accounting');
    records.push({start:BigInt(span.startTimeUnixNano),record});
  }
  assert(records.length,'No inference receipts');
  return records.sort((a,b)=>a.start<b.start?-1:a.start>b.start?1:0).map(r=>r.record);
}

// The two obligations share a trial, never a success flag. Export both
// available observations before reporting any failed obligations.
export function qualifySession(result,traces){
  const failures=[];
  try{
    result.answers=verifyAnswers(result.turns);
    assert(result.answers.jsonOnly,'JSON-only contract violated');
  }catch(error){failures.push(error);}
  try{
    result.usage=executions(traces);
    result.accounting=verifyCosts(result.turns,result.usage);
  }catch(error){failures.push(error);}
  if(failures.length)throw new AggregateError(failures,'Incomplete OpenCode qualification');
}

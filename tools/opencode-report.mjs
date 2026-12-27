// Classify a visible response without editing the recorded OpenCode text.
// A fenced array can have the right values and still violate JSON-only.
import assert from 'node:assert/strict';

export function assess({turns,usage}) {
  const expected=[[5,7,10],[10,14,20]];
  assert.equal(turns.length,expected.length);
  const format=turns.map(({text,firstMs,totalMs},i)=>{
    assert.ok(firstMs>0 && totalMs>=firstMs);
    const block=/^\x60{3}json\r?\n([^\x60]*)\r?\n\x60{3}$/.exec(text.trim());
    assert.deepEqual(JSON.parse(block?block[1]:text),expected[i]);
    return block?'markdown':'json';
  });
  // OpenCode can send auxiliary requests before any user-visible reply.
  assert.ok(usage.length>=turns.length);
  assert.equal(usage[0].cached,0);
  assert.ok(usage.at(-1).cached>0);
  for(const u of usage){
    assert.equal(u.outcome,'ok');
    assert.equal(u.prompt,u.prefill+u.cached);
    assert.ok(u.output>0 && u.firstVisibleSeconds>0);
  }
  return {format,jsonOnly:format.every(s=>s==='json'),extraCalls:usage.length-turns.length};
}

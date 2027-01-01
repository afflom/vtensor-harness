// Reproduce the exploratory pair. The worker exits by termination, so
// the exit hook is dormant. The final comparison uses the unmodified
// release worker and collects its counts in a separate lifecycle run.
import {registerHooks} from 'node:module';
import {lower} from './lower.mjs';
import assert from 'node:assert/strict';

const driver=new URL('../interleave/trial.mjs',import.meta.url);
const probe=new URL('../probe-browser.mjs?coordinates',import.meta.url);
registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==driver.href&&url!==probe.href)return result;
  let source=Buffer.from(result.source).toString();
  function edit(key,value){
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>value);
  }
  if(url===driver.href){
    edit('workers:output.activation.workers,','workers:output.activation.workers,pricing:output.pricing,');
  }else{
    edit('const server = createServer(',`let pricing;
    function serve(path){
      const bytes=readFileSync(join(build,path));
      if(path!=='esm/index.js')return bytes;
      const marker="if (verb === 'wllama.exit') {";
      const text=bytes.toString();
      assert.equal(text.split(marker).length,2);
      const code="const names="+JSON.stringify(${JSON.stringify(lower().proof.names)})+
        ";console.log('prism-price '+JSON.stringify(Module._prism_quote_observation?Object.fromEntries(names.map((name,i)=>[name,Module._prism_quote_observation(i)])):null));";
      return text.replace(marker,()=>marker+JSON.stringify(code).slice(1,-1));
    }
    const server = createServer(`);
    edit('? readFileSync(join(build, path))','? serve(path)');
    edit('if (trace) trace(m.text());',`if(m.text().startsWith('prism-price ')){
        assert.equal(pricing,undefined);
        pricing=JSON.parse(m.text().slice('prism-price '.length));
      }
      if (trace) trace(m.text());`);
    edit('return { output, roles, unused };','output.pricing=pricing;return { output, roles, unused };');
  }
  return {...result,source};
}});
await import('../scaled/trial.mjs');

// Parameterize the existing shell verifier by the artifact of the
// measured arm. Never accept both binaries for a single site.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import loan from '../../prism/column-loan/owner.json' with {type:'json'};
import previous from '../../prism/volume/stream.json' with {type:'json'};

const entry=process.argv[1];
const arm=entry.endsWith('/shell/compile.mjs')?'candidate':process.argv[4];
assert(['control','candidate'].includes(arm));
assert.equal(loan.base,previous.wasmSha256);
const shell=new URL('../shell/compile.mjs',import.meta.url);
const trial=new URL('../package-source/chat.mjs?headers',import.meta.url);
registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==shell.href&&url!==trial.href)return r;
  const text=Buffer.from(r.source).toString();
  const [from,to]=url===shell.href?
    ['digest===prior.wasmSha256','digest==='+JSON.stringify(arm==='candidate'?loan.wasm:loan.base)]:
    ['browser=await chromium.launch();',
      "browser=await chromium.launch({ignoreDefaultArgs:['--disable-dev-shm-usage']});"];
  assert.equal(text.split(from).length,2);
  return {...r,source:text.replace(from,to)};
}});

// Bind the original numerical checks to the packaged image. No source
// filename or third-party checkpoint directory is needed by the tests.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import assert from 'node:assert/strict';
const target=new URL('../scaled/rows.mjs',import.meta.url).href;
const folder=process.env.PRISM_TEST_VOLUME;
assert(folder);
let mounted=false;
registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==target)return result;
  let code=Buffer.from(result.source).toString();
  code=replace(code,"import {open} from 'node:fs/promises';",'');
  code=replace(code,"import {checkpointHeaders} from '../checkpoint-headers.mjs';",
    "import {imageOperands} from '../image/operands.mjs';");
  code=replace(code,"import {filenames} from '../probe-browser.mjs';",
    "const {checkpointHeaders,shards}=imageOperands(process.env.PRISM_TEST_VOLUME);");
  code=replace(code,'await open(filenames[i])','await shards[i].acquire()');
  mounted=true;
  return {...result,source:code};
}});
process.once('beforeExit',()=>assert(mounted,'Linked row oracle did not load the image'));

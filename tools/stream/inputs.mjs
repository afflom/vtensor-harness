// Reproduce the sealed provider in a checkout where the board model has
// advanced. Bind only this compiler's decoder import, without changing any
// files, the authenticated compiler source, or other consumers of the model.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import receipt from '../../prism/stream/numerical.json' with {type:'json'};
import snapshot from '../../bare-metal/context/checks/integer/decoder.json' with {type:'json'};

assert.equal(snapshot.admission.prismModel.modelKappa,receipt.linux.contract.modelKappa);
const compiler=new URL('../../native/stream/lower.mjs',import.meta.url).href;
const archived=new URL('../../bare-metal/context/checks/integer/decoder.json',import.meta.url).href;
registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL===compiler && specifier==='../../bare-metal/context/system/decoder.json')
      return next(archived,context);
    return next(specifier,context);
  }
});

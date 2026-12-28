import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {packetPlan} from '../src/prism/activation-packets.mjs';
import {resolveLayout,layouts} from '../src/prism/grouped-layout.mjs';
import {reductionIdentity} from '../src/prism/contractions.mjs';
import {deriveGrid,gridPlan} from './derive-grid.mjs';
import {derive} from './derive-grouped.mjs';
import {dispatch,derivePacking,assemble} from './derive-packing.mjs';

export function record(path){
  const source=name=>readFileSync('prism/products/'+name+'.rs','utf8');
  const access=source('direct');
  const bindings=source('encoded-graph'),pack=derivePacking();
  const guests=['compiled','grouped','oriented','direct','factored','encoded'];
  return {
    reductionIdentity,activation:packetPlan().subject,grid:gridPlan().binding,
    layouts:Object.fromEntries(Object.keys(layouts).map(k=>[k,resolveLayout(k).address])),
    loops:Object.fromEntries(['compact','unrolled'].map(form=>[form,identity(derive(access,form))])),
    expanded:identity(deriveGrid(false)),oriented:identity(deriveGrid(true)),
    dispatch:identity(dispatch(bindings)),assembly:identity(assemble(bindings,pack)),
    binaries:Object.fromEntries(guests.map(name=>[name,kappa(readFileSync(join(path,name+'-graph.wasm')))]))
  };
}
if(import.meta.main)console.log(JSON.stringify(record(process.argv[2]),null,2));

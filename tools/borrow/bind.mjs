import {bind} from '../stream/bind.mjs';
import parent from '../../prism/dependencies/result.json' with {type:'json'};
bind(parent,'borrow',s=>s.continuous);
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {stateEdge} from './state.mjs';
import original from '../../prism/dependencies/emission.json' with {type:'json'};
const path='prism/harness-model.json';
const {modelKappa,...model}=JSON.parse(readFileSync(path));
const current=model.facets.desiredState;
const proof=current.execution.schedule.borrow;
const checked=Object.fromEntries([...readFileSync('.local/build/borrow.log','utf8')
  .matchAll(/^(\w+) checked (\d+)$/gm)].map(([,grid,n])=>[grid,Number(n)]));
proof.state=stateEdge(original.validation.prismModel.facets.desiredState,current,proof,checked);
writeRecord(path,{...model,modelKappa:identity(model)});

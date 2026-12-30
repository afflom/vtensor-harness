// Link a single declared observation to its provider without staging Qwen.
import {bindBoard} from './board.mjs';
import fs from 'node:fs';
import {runtimeCompiler,replay} from './contract.mjs';
import {frameProgram,frameABI} from './operators.mjs';
import assert from 'node:assert/strict';
const [harness,provider,name,observation]=process.argv.slice(2);
const {admit,kappa}=await runtimeCompiler(harness);
const {console:evidence,source,workload,kernel}=JSON.parse(fs.readFileSync(0,'utf8'));
const board=admit(JSON.parse(evidence));
assert.ok(workload,"missing workload admission");
const graph=admit(JSON.parse(workload.evidence));
assert.equal(graph.modelKappa,workload.root,'wrong model address');
assert.equal(graph.execution.provider,board.modelKappa,'incompatible board contract');
assert.equal(graph.execution.capability,provider,'wrong numerical provider');
for(const key of ['states','events','initial','cells'])
  assert.deepEqual(graph[key],board[key],'incompatible lifecycle');
const platform=bindBoard({admit,kappa},board);
const {frames}=platform.execution;
assert.ok(Object.hasOwn(frames,graph.execution.frame),'ungranted frame');
assert.equal(frames[graph.execution.frame],kernel,'unauthorized frame substitution');
replay(graph,source);
assert.equal(kernel,graph.execution.frameSha256,'unauthorized frame substitution');
const abi=frameABI(graph.execution,kappa);
const body=frameProgram(graph.execution.workloads,provider,name,observation,{[provider]:abi});
assert.match(kernel,/^[0-9a-f]{64}$/,'missing kernel source identity');
const identity=kappa(Buffer.from(JSON.stringify([
  board.modelKappa,platform.modelKappa,graph.modelKappa,provider,name,observation,abi.frame,kernel,body
])));
process.stdout.write('const PROGRAM:&str="'+identity+'";\n'+body);

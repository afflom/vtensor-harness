import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {runtimeCompiler} from '../system/contract.mjs';
import {representations} from '../system/fields.mjs';
import {residues} from '../system/residues.mjs';

const {admit,kappa}=await runtimeCompiler(resolve(process.env.HARNESS||'../..'));
const read=file=>admit(JSON.parse(readFileSync(file)));
const {execution,modelKappa}=read('system/decoder.json');
const {projection}=read('system/console.json').execution;
const {units}=representations(execution.representations,projection);
const {source,evidence}=residues(execution.residues,units,kappa);
if(process.argv.includes('--linked'))assert.equal(source,readFileSync('.local/system/residues.rs','utf8'));
console.log(JSON.stringify({decoder:modelKappa,program:kappa(Buffer.from(source)),wires:Object.fromEntries(evidence)},null,2));

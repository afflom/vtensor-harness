// Compile the bound Verdant recurrence. All surrounding domain checks,
// range reduction, final scaling and scalar consumers stay in the input.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import graph from '../../prism/harness-model.json' with {type:'json'};
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {recurrence} from '../../prism/obligations/rounded.mjs';
import {replace} from '../ready/lower.mjs';

const read=f=>readFileSync(f,'utf8');
const source=read('prism/products/ops.rs');
const parameters=read('prism/products/exponential.rs');
const {rowProgram}=graph.facets.desiredState.execution;
assert.equal(kappa(Buffer.from(source)),rowProgram.operations);
assert.equal(kappa(Buffer.from(parameters)),rowProgram.exponential);
function block(text,begin,end){
  assert.equal(text.split(begin).length,2);
  const i=text.indexOf(begin),j=text.indexOf(end,i);
  assert(i>=0&&j>i);
  return text.slice(i,j);
}
const body=s=>block(s,'fn nearest(', 'pub fn sigmoid(');
const loop=s=>block(s,'    let residual = nearest(', '    let divisor =');
const law=body(source);
const packed=replace(law,block(law,'    let (power, r) =','    let normal ='),
  block(law,'    let (power, r) =','    let normal =').trimEnd().replace(/\s*\n\s*/g,' ')+'\n');

export function lower(text=source,constants=parameters){
  assert.equal(identity(constants),identity(parameters));
  assert(text.includes('include!("exponential.rs");'));
  const input=body(text);
  assert(input===law||input===packed,'Changed exponential law');
  const entries=[...constants.matchAll(/^const (\w+): u(\d+) = (\d+);$/gm)];
  const param=name=>{
    const matches=entries.filter(e=>e[1]===name);
    assert.equal(matches.length,1);
    const [,,bits,value]=matches[0];
    assert.equal(BigInt(bits),width);
    return BigInt(value);
  };
  const width=BigInt(law.match(/fn nearest\(n: u(\d+), d: u\1\)/)[1]);
  const domain={width,order:param('ORDER'),unit:param('UNIT'),logarithm:param('LN_TWO'),reduction:param('REDUCTION')};
  const {lines,result,...evidence}=recurrence(domain);
  const expression=[...lines,'let y = '+result+';'].map(line=>'    '+line+'\n').join('');
  const output=replace(text,loop(input),expression);
  const proof={...evidence,definition:identity(law),parameters:identity(constants),expression:identity(expression)};
  return {output,proof};
}

if(import.meta.main){
  const root=join(process.argv[2],'activations/src'),path=join(root,'ops.rs');
  const ops=read(path);
  const {output,proof}=lower(ops,read(join(root,'exponential.rs')));
  writeFileSync(path,output);
  console.log(JSON.stringify({...proof,input:identity(ops),result:identity(output)},null,2));
}

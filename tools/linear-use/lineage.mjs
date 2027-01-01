// When an arithmetic image advances, preserve every historical verifier's
// original inputs along the reverse dependency edges of the archive.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {identity} from '../../src/prism/intent.mjs';
import {replace} from '../ready/lower.mjs';

const read=file=>readFileSync(file,'utf8');
const record=file=>JSON.parse(read(file));
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const dir='prism/linear-use/';
export function edge(){
  const {decision,selection}=record(dir+'selection.json');
  const {control:previous,candidate:current}=selection.combined;
  assert(decision.eligible&&decision.selected===current&&selection.selected===current);
  assert.notEqual(previous,current);
  const entries=Object.entries(record(dir+'assets.json')).filter(([p])=>p.endsWith('.wasm'));
  assert.equal(entries.length,1);
  const [[,blob]]=entries;
  assert.match(blob,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
  const bytes=Number(git('cat-file','-s',blob));
  assert(Number.isSafeInteger(bytes)&&bytes>0);
  const old=execFileSync('git',['cat-file','blob',blob],{maxBuffer:bytes});
  assert.equal(old.length,bytes);
  assert.equal(createHash('sha256').update(old).digest('hex'),previous);
  return {current,previous,bytes,blob};
}
if(import.meta.main){
  const path=dir+'predecessor.json',history=record(path);
  const lineage=dir+'lineage.json';
  assert(!existsSync(lineage));
  const transition=edge();
  const outputs=new Map();
  function stage(file,source){
    const blob=git('rev-parse','HEAD:'+file);
    assert.equal(git('hash-object',file),blob);
    assert(!Object.hasOwn(history,file));
    history[file]={blob,address:identity(read(file))};
    outputs.set(file,source);
  }
  const input='tools/interleave/history.mjs';
  stage(input,"import transition from '../../"+lineage+"' with {type:'json'};\n"+
    replace(read(input),'const transitions=[...factors,','const transitions=[transition,...factors,'));
  const consumers=readdirSync('tools').sort().map(k=>'tools/'+k+'/verify.mjs')
    .filter(file=>existsSync(file)&&read(file).includes('[path,predecessor(path)]'));
  for(const dependency of outputs.keys()){
    for(const file of consumers){
      if(file===dependency)continue;
      const source=read(file);
      if(!source.includes("'"+dependency+"'"))continue;
      // Only the changed dependency is archived here. Self and other
      // bindings still resolve through the verifier's own evidence.
      stage(file,"import {predecessor as archivedInput} from '../linear-use/history.mjs';\n"+
        replace(source,'[path,predecessor(path)]',"[path,(path==='"+dependency+"'?archivedInput:predecessor)(path)]"));
    }
  }
  assert(outputs.size>1);
  for(const [file,source] of outputs)writeFileSync(file,source);
  writeFileSync(path,JSON.stringify(history,null,2)+'\n');
  writeFileSync(lineage,JSON.stringify(transition,null,2)+'\n',{flag:'wx'});
  console.log([...outputs.keys()]);
}

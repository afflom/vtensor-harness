// Feed the second question only after seeing the first complete answer.
// Read the native output separately after the CLI exits.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';

const dir=process.argv[2],fixtures=['python','next'];
const read=name=>readFileSync(join(dir,name),'utf8');
const child=spawn(process.execPath,['tools/complete.mjs','--session','--line'],
  {stdio:['pipe','pipe','inherit']});
const done=once(child,'close');
const stream=createInterface({input:child.stdout,crlfDelay:Infinity});
let index=0,begin,answer,steps;
const result=[];
function ask(){
  const text=read(fixtures[index]);
  if(index>0)assert.ok(text.startsWith(read(fixtures[index-1])+answer));
  begin=performance.now();
  answer='';
  steps=[];
  child.stdin.write(JSON.stringify(text)+'\n');
}
try{
  ask();
  for await(const line of stream){
    const {text,finish,terminal,position}=JSON.parse(line);
    assert.ok(index<fixtures.length);
    assert.equal(typeof text,'string');
    assert.equal(typeof finish,'boolean');
    assert.equal(typeof terminal,'boolean');
    answer+=text;
    steps.push({position,text,finish,terminal,micros:Math.ceil((performance.now()-begin)*1000)});
    if(finish){
      result.push({answer,steps});
      console.error(fixtures[index],steps.length,steps[0].micros,steps.at(-1).micros);
      if(++index===fixtures.length)child.stdin.end();
      else ask();
    }
  }
  assert.deepEqual(await done,[0,null]);
  assert.equal(result.length,fixtures.length);
  for(const [i,name] of fixtures.entries())
    assert.equal(result[i].answer,read(name+'.native/completion.txt'));
  console.log(JSON.stringify(result,null,2));
}finally{
  child.stdin.end();
  if(child.exitCode===null&&child.signalCode===null)child.kill();
}

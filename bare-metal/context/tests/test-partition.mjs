import assert from 'node:assert/strict';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compilePartition,quotient,residuals,scanner} from './partition-machine.mjs';
import {verifyQuotient} from './partition-proof.mjs';
import {resolveProjection} from '../system/projections.mjs';

const harness=resolve(process.env.HARNESS||'../..');
const read=path=>JSON.parse(readFileSync(path));
const {language}=await resolveProjection(harness);
const program=read('system/decoder.json').admission.prismModel.facets.desiredState.execution;
const spec=program.runtime.lexical;
const domain=join(harness,'decoder/prism/byte-domain.json');
const raw=compilePartition(spec,language.contractions,read(domain));
const proof=quotient(raw);
verifyQuotient(raw,proof);
const {machine}=proof;
let splits=0;
function compare(target,text,expected){
  const bytes=Buffer.from(text);
  for(let cut=0;cut<=bytes.length;cut++){
    const actual=[];
    const stream=scanner(target,value=>actual.push(value));
    stream.push(bytes.subarray(0,cut));
    assert.deepEqual(actual,expected.slice(0,actual.length),'premature emission');
    stream.push(bytes.subarray(cut));
    stream.finish();
    assert.deepEqual(actual,expected);
    splits++;
  }
}

// Direct comparison with the published, whole-text function in its own
// module scope. The classifier and scalar transition loop are independent.
const work=mkdtempSync(join(tmpdir(),'prism-scalar-'));
try{
  const root=join(work,'src/prism');
  mkdirSync(root,{recursive:true});
  mkdirSync(join(work,'prism'));
  copyFileSync(join(harness,'decoder/src/prism/segmentation.mjs'),join(root,'segmentation.mjs'));
  symlinkSync(join(harness,'src/prism/intent.mjs'),join(root,'intent.mjs'));
  symlinkSync(domain,join(work,'prism/byte-domain.json'));
  const {partition,segments}=await import(pathToFileURL(join(root,'segmentation.mjs')));
  assert.equal(partition,spec.partition);
  const check=text=>compare(machine,text,[...segments(text)]);
  const representative=[];
  for(const [point,column] of machine.intervals)
    representative[column]??=String.fromCodePoint(point);
  // Shortest reachability witnesses followed by every alphabet class.
  const path=new Map([[machine.initial,'']]);
  for(const [state,prefix] of path){
    for(const [symbol,[,next]] of machine.table[state].row.entries()){
      const word=prefix+representative[symbol];
      check(word);
      if(next!==null&&!path.has(next))path.set(next,word);
    }
  }
  assert.equal(path.size,machine.table.length);
  for(const [point] of machine.intervals)check(' '+String.fromCodePoint(point)+'a');
  for(const suffix of language.contractions){
    check(spec.prefix+suffix.toUpperCase()+'b');
    check(spec.prefix+suffix.slice(0,-1));
  }
  for(const text of ['', '\ufeff你好\u0301','\r  \t\n \u2000a', '   z', '   ', ' 😀👩🏾‍💻!\r\n\n12',
    "can't I've 'r 'sabc 've.", '\t \n\u2028 1', 'a\0a\r\n', '1e\u0301二٣'])check(text);
}finally{rmSync(work,{recursive:true,force:true});}

// Independent measurement grammar. A polarity marker belongs to a
// following sample. The class outside the sample alphabet emits singly.
const sensor={rules:[
  ['run','digit',['only','+']],['single','delimiter']]};
const alphabet={lower:[],ranges:[[0,'delimiter'],[48,'digit'],[58,'delimiter']]};
const relation=compilePartition(sensor,[],alphabet);
const meter=quotient(relation);
verifyQuotient(relation,meter);
compare(meter.machine,'+12-3++45\n6🔥',['+12','-','3','+','+45','\n','6','🔥']);
compare(meter.machine,'7+',['7','+']);
// Class labels and unused fold records have no computational identity.
const relabel=name=>'observed '+name;
const other={rules:sensor.rules.map(([rule,label,...args])=>[rule,relabel(label),...args])};
const classes={ranges:alphabet.ranges.map(([point,name])=>[point,relabel(name)])};
assert.deepEqual(quotient(compilePartition(other,[],classes)).machine,meter.machine);
const reorder=structuredClone(sensor);
reorder.rules.reverse();
compare(quotient(compilePartition(reorder,[],alphabet)).machine,'+42',['+','42']);
for(const edit of [s=>s.rules.pop(),s=>s.rules[0][1]='absent',
  s=>s.rules[0][2][0]='invalid',s=>s.rules[0][2][1]='++',s=>s.rules[0][0]='unknown']){
  const altered=structuredClone(sensor);
  edit(altered);
  assert.throws(()=>compilePartition(altered,[],alphabet));
}
assert.throws(()=>residuals(['1'],[{terms:[{test:0,repeat:true}],save:'end'}]),/nullable/);
assert.throws(()=>residuals(['1'],[{terms:[{test:0}],save:'prior'}]),/zero-width/);
assert.throws(()=>compilePartition(spec,['a','ab'],read(domain)),/ambiguous/);
assert.throws(()=>compilePartition({...spec,newline:['X']},language.contractions,read(domain)),
  /line outside/);
const invalid=scanner(machine,()=>assert.fail('published invalid UTF-8'));
assert.throws(()=>invalid.push(Uint8Array.of(0xff)),TypeError);
assert.throws(()=>invalid.push(Buffer.from('a')));
assert.throws(()=>invalid.finish());
const incomplete=scanner(machine,()=>assert.fail('published incomplete scalar'));
incomplete.push(Uint8Array.of(0xe2));
assert.throws(()=>incomplete.finish(),TypeError);
assert.throws(()=>incomplete.finish());
assert.throws(()=>incomplete.push(Buffer.alloc(0)));
console.log('Verified',splits,'delivery splits across',machine.table.length,'states and a separate sensor grammar');

import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {identity} from '../src/prism/intent.mjs';
import {domain,meter,names,project} from '../tools/dispatch/lower.mjs';
import binding from '../prism/dispatch/binding.json' with {type:'json'};

test('the descriptor projection retains the admitted row call and its column domain',()=>{
  const {input}=binding;
  assert.deepEqual(binding.names,names);
  assert.deepEqual(domain(input),binding.domain);
  assert.throws(()=>project({...input,claim:""}));
  assert.throws(()=>project({...input,columns:0}));
  const compiled=project(input);
  assert.equal(identity(compiled),binding.code);
  assert(compiled.schedule.replaceAll(/\s/g,'').includes(input.invoke.replaceAll(/\s/g,'')));
  assert.throws(()=>project({...input,rows:0}));
  assert.throws(()=>project({...input,rows:input.rows/3}));
});

test('published descriptor owns every sparse row once and drains before replacement',()=>{
  const dir=mkdtempSync(join(tmpdir(),'prism-descriptor-'));
  try{
    for(const [key,value] of Object.entries(project(binding.input)))writeFileSync(join(dir,key+'.h'),value);
    writeFileSync(join(dir,'meter.h'),meter().replace('#include <emscripten/emscripten.h>',''));
    const program=join(dir,'witness');
    const rows=binding.input.rows;
    execFileSync('cc',['-O2','-pthread','-std=gnu11','-I',dir,'-DTILE_ROWS='+rows,
      '-DMAX_ROWS='+(rows*4+1),'tools/dispatch/check.c','-o',program]);
    execFileSync(program,[],{timeout:30000});
  }finally{rmSync(dir,{recursive:true,force:true});}
});

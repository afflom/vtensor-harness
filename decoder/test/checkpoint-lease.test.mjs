import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {authenticateOperands} from '../tools/trunk-reader.mjs';

test('a supervisor transfers authenticated files and refuses changed backing or grant evidence',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'prism-descriptors-'));
  const original=Buffer.from('original operand'),path=join(dir,'payload');
  const sha256=createHash('sha256').update(original).digest('hex');
  const shards=[{sha256,bytes:original.length}];
  let files;
  try{
    writeFileSync(path,original);
    await assert.rejects(authenticateOperands([{...shards[0],sha256:'invalid'}],[path]));
    files=await authenticateOperands(shards,[path]);
    const {stdio,receipts}=files.grant();
    const worker=`
      import assert from 'node:assert/strict';
      import {inheritOperands} from './tools/trunk-reader.mjs';
      const [shards,receipts]=process.argv.slice(1).map(x=>JSON.parse(x));
      const [r]=receipts;
      assert.throws(()=>inheritOperands(shards,[]));
      assert.throws(()=>inheritOperands(shards,[{...r,slot:1}]));
      assert.throws(()=>inheritOperands(shards,[{...r,source:'different'}]));
      assert.throws(()=>inheritOperands(shards,[{...r,stamp:[]}]));
      const lease=inheritOperands(shards,receipts);
      const operand={source:r.source,offset:0,bytes:shards[0].bytes};
      assert.equal(lease.read(operand,0,operand.bytes).toString(),'original operand');
      assert.throws(()=>lease.read(operand,1,operand.bytes));
      lease.close();
      assert.throws(()=>lease.read(operand,0,1));
    `;
    execFileSync(process.execPath,['--input-type=module','-e',worker,JSON.stringify(shards),JSON.stringify(receipts)],{stdio});
    files.check();
    writeFileSync(path,Buffer.alloc(original.length+1));
    assert.throws(()=>files.grant(),/Changed checkpoint/);
    assert.ok(files.signal.aborted);
    assert.throws(()=>files.check());
  }finally{files?.close();rmSync(dir,{recursive:true});}
});

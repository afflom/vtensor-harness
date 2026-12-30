// Admit the checked target actually consumed by Cargo. Upstream locks come
// from the pinned vTensor archive, never from the executing installation.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

export function resolve(tree,domain,operation,library,read=readFileSync){
  const dir=join(tree,'generated',domain);
  const lock=JSON.parse(read(join(tree,domain+'-kernel.lock')));
  assert.equal(lock.spec,'prism/kernel-lock/1');
  const result=JSON.parse(read(join(dir,'result.json')));
  assert.equal(result.result_id,lock.source.result);
  assert.equal(result.verification.attestation_id,lock.source.attestation);
  function checked(file){
    const bytes=read(join(dir,file.path));
    assert.equal(bytes.length,file.byte_length,file.path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256,file.path);
    return bytes;
  }
  const {attestation,compiler_input}=result.verification;
  assert.equal(JSON.parse(checked(attestation)).attestation_id,lock.source.attestation);
  const source=JSON.parse(checked(compiler_input));
  const roots=result.roots.filter(x=>x.root===operation);
  assert.equal(roots.length,1);
  const [root]=roots;
  assert.equal(source.roots[root.index],operation);
  checked(root.program);
  const targets=root.outputs.filter(x=>x.target.id==='rust-core');
  assert.equal(targets.length,1);
  const [{certification,crate,package:pkg}]=targets;
  assert.equal(certification.status,'kernel-checked');
  assert(certification.certificates.length);
  for(const cert of certification.certificates)checked(cert.file);
  assert.equal(pkg.directory,join('packages','rust-core',library));
  assert.equal(pkg.export,'run');
  checked(crate);
  for(const file of pkg.files)checked(file);
  const implementation=join(pkg.directory,'src/lib.rs');
  const entry=pkg.files.find(f=>f.path===implementation);
  for(const file of [crate,entry]){
    const path=join('generated',domain,file.path);
    assert.deepEqual(lock.files.filter(f=>f.path===path),[{path,sha256:file.sha256}]);
  }
  return {operation,library,result:result.result_id,program:root.program.sha256,implementation:entry.sha256};
}

if(import.meta.main){
  const tree=process.argv[2];
  const required=JSON.parse(readFileSync(new URL('bindings.json',import.meta.url)));
  const kernels=required.map(({domain,operation,library})=>resolve(tree,domain,operation,library));
  console.log(JSON.stringify(kernels,null,2));
}

import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import parent from '../../prism/overlap/result.json' with {type:'json'};
import model from '../../prism/harness-model.json' with {type:'json'};
import {patchSet} from '../release-contract.mjs';
assert.equal(model.modelKappa,parent.build.modelKappa);
assert.equal(patchSet(),parent.build.patchKappa);
function rewrite(path,rules){
  let text=readFileSync(path,'utf8');
  for(const [anchor,to] of rules){
    assert.equal(text.split(anchor).length,2,String(anchor));
    text=text.replace(anchor,()=>to);
  }
  writeFileSync(path,text);
}
const input='native/witness/leases.mjs';
const manifest='decoder/distribution.json';
const files=JSON.parse(readFileSync(manifest));
files.paths.push(input);
writeFileSync(manifest,JSON.stringify(files,null,2)+'\n');
rewrite('tools/release-contract.mjs',[["'native/assemble.sh'","'native/assemble.sh',"+JSON.stringify(input)]]);
// Extend only the lifetime of the open description. Preserve the entire
// admitted stream, digest, SIMD dispatch and wire format.
rewrite('native/activation/stream.c',[
  ['#include "blake3.h"',`#define _GNU_SOURCE
#include <sys/prctl.h>
#include <signal.h>
#include <string.h>
#include "blake3.h"`],
  ['int main(void) {','int main(int argc, char **argv) {'],
  ['    struct stat st;',`    if (argc != 1) {
        if (argc != 2 || strcmp(argv[1], "--lease")) return EXIT_FAILURE;
        const pid_t owner = getppid();
        if (prctl(PR_SET_PDEATHSIG, SIGKILL) || getppid() != owner ||
            fcntl(fd, F_SETLEASE, F_RDLCK) || fcntl(fd, F_SETOWN, owner)) return EXIT_FAILURE;
    }
    struct stat st;`]
]);
// Both imported operations consume exactly the previous framed verifier.
const receipt='native/activation/receipt.mjs';
const body=readFileSync(receipt,'utf8');
const start=body.indexOf('    const child=spawn('),end=body.indexOf('    const after=await stat');
assert(start>0&&end>start);
const stream=body.slice(start,end);
rewrite(receipt,[[stream,`    const verified=await consume(file,join(runtime,'bin','verify-stream'),expected,signal);
`],['return {bytes:Number(observed[1]),kappa:prefix+observed[2]};','return verified;']]);
const reader=stream
  .replace("spawn(join(runtime,'bin','verify-stream'),[],","spawn(program,command,")
  .replace("'ignore'],signal","'ignore'],signal,killSignal:'SIGKILL'")
  .replace('    const prefix=', '    control?.bind(child);\n    const prefix=')
  .replace('!equalKappa(prefix+observed[2],expected.kappa)', 'expected.kappa!==null&&!equalKappa(prefix+observed[2],expected.kappa)')
  .replaceAll('expected.kappa.slice','wire.slice').replace('expected.kappa.indexOf','wire.indexOf');
assert(reader.includes('spawn(program,command,{')&&reader.includes('control?.bind(child)')&&reader.includes("killSignal:'SIGKILL'"));
writeFileSync(receipt,readFileSync(receipt,'utf8')+`
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
const format=kappa(new Uint8Array());
async function consume(file,program,expected,signal,command=[],control){
    const wire=expected.kappa??format;
${reader}    return {bytes:Number(observed[1]),kappa:prefix+observed[2]};
}
export function attest(file,program,bytes,signal,control){
  return consume(file,program,{bytes,kappa:null},
    signal,['--lease'],control);
}
`);
rewrite('src/native/handoff.mjs',[
  ["import {createReadStream} from 'node:fs';","import {evidence} from '../../native/witness/leases.mjs';"],
  ["import {createVerifier} from '../prism/payload.mjs';",''],
  [/async function digest\(path\)\{[\s\S]*?\n\}\n/,''],
  ['function registry(dir,binding,sdk){','function registry(dir,binding,sdk,witness){'],
  ['// Only overlapping reads can share a proof. Reopening a file after the\n  // last borrow always requires a new integrity check.',
   '// Reader overlap controls retirement. A kernel lease independently\n  // determines how long the digest remains usable.'],
  [/      const version=async\(\)=>\{[\s\S]*?(?=      readers.set\(key,)/,
    '      const proof=witness.resolve(key,record,path);\n'],
  ['    replicas.delete(key);records.delete(key);','    replicas.delete(key);records.delete(key);\n    await witness.release(key);'],
  ['      const reservation=await exclusive(()=>place(quote,pinned,live));',
   '      let pin;\n      const reservation=await exclusive(()=>place(quote,pinned,live));'],
  ['const proof=await digest(payload);','pin=await witness.publish(payload,planned.bytes,backend.signal);\n        const proof={bytes:pin.bytes,kappa:pin.kappa};'],
  ['          try{await rename(commit,file(key,\'json\'));}',`          try{
            await pin.validate(file(key,'bin'));
            await rename(commit,file(key,'json'));
          }`],
  ['          records.set(key,record);','          witness.keep(key,pin);\n          pin=undefined;\n          records.set(key,record);'],
  ['try{await remove(commit);await remove(payload);}','try{await pin?.close();await remove(commit);await remove(payload);}'],
  ['costs.read+=performance.now()-started;', 'witness.consumed(key);\n      costs.read+=performance.now()-started;'],
  ['return {open,records,discard,borrow,','return {file,open,records,discard,borrow,'],
  ['  const pool=registry(dir,binding,sdk);\n  await pool.open();',`  const witness=evidence(config.cwd,dir,sdk,capacity().threads);
  const pool=registry(dir,binding,sdk,witness);
  await pool.open();
  await witness.start(pool.records,pool.file);`],
  ['      await op.done;\n      current=undefined;',`      const {plan}=await op.done;
      current=undefined;
      for(const [key,r] of pool.records)if(r.owner===plan.owner&&r.template===plan.template&&
        r.history===plan.history&&r.positions===plan.positions&&r.cuts.length===plan.cuts.length&&
        r.cuts.every((c,i)=>c.key===plan.cuts[i].key))return key;`],
  ['        if(reload&&!backend.signal.aborted)return park();',`        if(reload&&!backend.signal.aborted){
          let last;
          try{last=await park();}
          finally{if(primary)await witness.finish(true,pool.records,last);}
          return;
        }`],
  [`          if(primary)await pool.exclusive(async()=>{
            for(const key of pool.records.keys())await pool.discard(key);
          });`,`          if(primary){
            await witness.finish(false,pool.records);
            await pool.exclusive(async()=>{
              for(const key of pool.records.keys())await pool.discard(key);
            });
          }`],
  ['    attach:launch=>attach(launch,false)','    foreground:witness.foreground,evidence:witness.stats,\n    attach:launch=>attach(launch,false)']
]);
rewrite('src/native/api.mjs',[
  ['    if(path===routes.responses||',`    if(method==='POST'&&transfer?.foreground){
      const release=transfer.foreground();
      res.once('close',release);
    }
    if(path===routes.responses||`],
  ['        ...pool.status() });','        verification:transfer?.evidence?.(),...pool.status() });']
]);
rewrite('src/telemetry.mjs',[
  ['      placement(reason,positions) {',`      proof(stage,bytes,micros) {
        span.setAttributes({'vtensor.continuation.proof':stage,
          'vtensor.continuation.verified_bytes':bytes,'vtensor.continuation.verify_us':micros});
      },
      placement(reason,positions) {`]
]);

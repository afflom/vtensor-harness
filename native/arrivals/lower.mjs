// Qualification only. Derive monotonic readiness and dispatch witnesses
// from the admitted Linux projection. No production prompt trace.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
const [src,path,prior]=process.argv.slice(2);
const parent=JSON.parse(readFileSync(prior));
const file=join(src,'leaves.rs');
let code=readFileSync(file,'utf8');
const before=identity(code);
assert.equal(before,parent.updates.leaves.after);
function lower(key,value){
  assert.equal(code.split(key).length,2,key);
  code=code.replace(key,()=>value);
}
// A cross-process clock bracket bounds the offset of every relative
// Instant without assuming the representation of std::time::Instant.
const clock=code.slice(code.indexOf('struct Cpu('),code.indexOf('    fn elapsed(self)'));
assert(clock.includes('libc::CLOCK_THREAD_CPUTIME_ID'));
lower('struct Resident {',clock.replaceAll('Cpu','Monotone')
  .replace('CLOCK_THREAD_CPUTIME_ID','CLOCK_MONOTONIC')+'}\nstruct Resident {');
lower('        let mark = self.clock;',`        let mark = self.clock;
        let low = Monotone::start()?.0;
        let anchor = Instant::now();
        let high = Monotone::start()?.0;
        require_tensor(high >= low)?;`);
lower('        for (g, &key) in keys.iter().enumerate() {',`        let ready = anchor.elapsed().as_nanos();
        let mut disclosed = Vec::with_capacity(keys.len());
        for (g, &key) in keys.iter().enumerate() {
            disclosed.push(anchor.elapsed().as_nanos());`);
lower('jobs.push((g, first, chunk, dst, 0u128, 0u128, 0u128));',
  'jobs.push((g, first, chunk, dst, 0u128, 0u128, 0u128, 0u128));');
lower('        if !jobs.is_empty() {',`        let issue = anchor.elapsed().as_nanos();
        if !jobs.is_empty() {`);
lower('publish, ticks, span, wait)))','publish, ticks, span, wait, began)))');
lower('                    *ticks = cpu.elapsed()?;',`                    *began = t.duration_since(anchor).as_nanos();
                    *ticks = cpu.elapsed()?;`);
lower('        for (g, _, _, _, ticks, span, wait) in jobs {',`        let joined = anchor.elapsed().as_nanos();
        let mut ranges = vec![(joined,0u128);keys.len()];
        for (g, _, _, _, ticks, span, wait, began) in jobs {
            ranges[g].0 = ranges[g].0.min(began);
            ranges[g].1 = ranges[g].1.max(began+span);`);
lower('        self.route = Some(route);',`        let mut witness = String::new();
        use std::fmt::Write as _;
        for (g,&(_,offset,_,width)) in s.groups.iter().enumerate() {
            let id = ids.get(offset as usize / stride).ok_or(INVALID)?;
            if g != 0 { witness.push(','); }
            let mode = match modes[g] {
                Choice::Borrow=>"resident", Choice::Prepare=>"publish",
                Choice::Direct=>"direct", Choice::Indexed=>"indexed"
            };
            let (first,last)=ranges[g];
            write!(witness,r#"[{:?},{},{},"{}",{},{},{}]"#,id,width,disclosed[g],mode,resolved[g],first,last)
                .map_err(BackendError::invalid)?;
        }
        eprintln!(r#"PRISM_ARRIVALS ["{}","{}",{},{},{},{},{},{},[{}]]"#,
          low,high,ready,issue,joined,grid.bytes(),blocks,height,witness);
        self.route = Some(route);`);
writeFileSync(file,code);
const proof={input:parent.output,contract:parent.contract,before,after:identity(code),
  events:['ready','disclosed','issue','first','last','join'],clock:'CLOCK_MONOTONIC'};
writeFileSync(path,JSON.stringify({...proof,output:identity(proof)},null,2)+'\n');

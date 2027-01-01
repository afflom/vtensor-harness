// Generate a read-only alias for the physical intervals consumed in full.
// Keep the parent's hasher, descriptor lease, framing and error checks.
// The same stream must still establish every byte, including gaps.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
function once(s,a,b){
  assert.equal(s.split(a).length,2,String(a));
  return s.replace(a,()=>b);
}
export function realize(parent,parts){
  const seen=new Set();
  const code=parts.map(({kappa,bytes,ranges})=>{
    assert.match(kappa,/^blake3:[a-f0-9]{64}$/);
    assert(!seen.has(kappa)&&Number.isSafeInteger(bytes)&&bytes>0);
    seen.add(kappa);
    let end=0;
    const intervals=ranges.map(([a,b])=>{
      assert(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=end&&b>a&&b<=bytes);
      end=b;
      return '{'+a+','+b+'}';
    });
    return `if (!strcmp(argv[1], "${kappa}")) {
            static const struct span plan[] = {${[...intervals,'{'+bytes+','+bytes+'}'].join(',')}};
            if (st.st_size != ${bytes}) return EXIT_FAILURE;
            next = plan;
        }`;
  });
  assert(code.length);
  const consume=parent.match(/^ +blake3_hasher_update\(&hash, input, \(size_t\)n\);$/gm);
  assert.equal(consume?.length,1);
  const update=consume[0].trim().replace('input, (size_t)n','base + delta, length');
  let source=once(parent,'#include <unistd.h>','#include <unistd.h>\n#include <sys/mman.h>');
  source=once(source,'if (argc != 1) {','if (argc != 1 && !strcmp(argv[1], "--lease")) {');
  const anchor='    blake3_hasher hash;';
  source=once(source,anchor,`    struct span {off_t start, end;};
    const struct span opaque = {st.st_size, st.st_size};
    const struct span *next = &opaque;
    if (argc != 1 && strcmp(argv[1], "--lease")) {
        if (argc != 2) return EXIT_FAILURE;
        ${code.join(' else ')} else return EXIT_FAILURE;
    }
    const long page = sysconf(_SC_PAGESIZE);
    if (page <= 0) return EXIT_FAILURE;
${anchor}`);
  const step='        ssize_t n = read(fd, input, width);';
  return once(source,step,`        if (total == next->start && total < st.st_size) {
            const size_t delta = total % page;
            const size_t length = next->end - total;
            if (!length || length > SIZE_MAX - delta) return EXIT_FAILURE;
            const size_t size = delta + length;
            unsigned char *base = mmap(NULL, size, PROT_READ, MAP_SHARED, fd, total - delta);
            if (base == MAP_FAILED) return EXIT_FAILURE;
            ${update}
            if (munmap(base, size)) return EXIT_FAILURE;
            total = next->end;
            if (lseek(fd, total, SEEK_SET) != total) return EXIT_FAILURE;
            next++;
            continue;
        }
        if (total > next->start) return EXIT_FAILURE;
        const size_t gap = next->start - total;
        ssize_t n = read(fd, input, gap && gap < width ? gap : width);`);
}
if(import.meta.main){
  const [tree,plan,destination]=process.argv.slice(2);
  const read=name=>readFileSync(join(tree,'native/activation',name),'utf8');
  const text=read('stream.c'),receipt=read('receipt.mjs');
  const contract=JSON.parse(readFileSync(plan));
  const candidate=realize(text,contract.parts);
  const adapted=once(receipt,"'bin','verify-stream'),expected,signal);",
    "'bin','verify-stream'),expected,signal,expected.sha256?[expected.kappa]:[]);");
  writeFileSync(join(destination,'stream.c'),candidate);
  writeFileSync(join(destination,'receipt.mjs'),adapted);
  console.log(JSON.stringify({plan:identity(contract),prior:identity(text),stream:identity(candidate),
    receipt:identity(adapted)},null,2));
}

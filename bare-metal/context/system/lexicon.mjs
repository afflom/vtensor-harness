// Build the board's tables using the harness GGUF reader and lexical compiler.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const [h, file] = process.argv.slice(2);
const source = path.resolve('.local/src/prism');
fs.mkdirSync(source, {recursive:true});
fs.mkdirSync('.local/prism', {recursive:true});
if (!fs.existsSync('.local/node_modules')) fs.symlinkSync(path.join(h,'node_modules'),'.local/node_modules');
for (const [root,modules,data] of [
  [h,['intent','execution','schedule'],['harness-model','provider','fulfillment','capabilities']],
  [path.join(h,'decoder'),['gguf','lexicon','context','segmentation'],['byte-domain','lexicon']]
]) {
  for (const name of modules) fs.copyFileSync(path.join(root,'src/prism',name+'.mjs'),path.join(source,name+'.mjs'));
  for (const name of data) fs.copyFileSync(path.join(root,'prism',name+'.json'),'.local/prism/'+name+'.json');
}
// Expose the build-time functions only in the generated local module.
fs.appendFileSync(path.join(source,'lexicon.mjs'),'\nexport {read,compile};\n');
const load = name => import(pathToFileURL(path.join(source,name+'.mjs')));
const {readHeader} = await load('gguf');
const {read,compile} = await load('lexicon');
const lex = JSON.parse(fs.readFileSync('.local/prism/lexicon.json'));
assert.equal(lex.source, JSON.parse(fs.readFileSync('checkpoint.json')).root);
const fd = fs.openSync(file,'r');
try {
  const header = await readHeader({
    size: fs.fstatSync(fd).size,
    slice: (start,end) => ({arrayBuffer: () => {
      const buf = new Uint8Array(end-start);
      assert.equal(fs.readSync(fd,buf,0,buf.length,start),buf.length);
      return buf.buffer;
    }})
  });
  const tables = compile(read(header),lex.ends);
  tables.pairs = BigUint64Array.from(tables.pairs,BigInt);
  for (const [name,values] of Object.entries(tables)) fs.writeFileSync('.local/'+name+'.bin',values);
} finally {
  fs.closeSync(fd);
}

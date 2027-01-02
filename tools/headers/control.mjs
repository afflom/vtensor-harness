import {paths,verify} from '../shell/compile.mjs';
import {readFileSync,copyFileSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import assert from 'node:assert/strict';
import reference from '../../prism/shell/compiled.json' with {type:'json'};

const dir=join(process.argv[2],'published');
mkdirSync(dir);
assert.deepEqual(verify('.'),reference);
const all=paths(readFileSync('service-worker.js','utf8'));
for(const item of new Set([...all,'build.json','config.json','service-worker.js',reference.image.path])){
  const file=item==='./'?'index.html':item;
  mkdirSync(dirname(join(dir,file)),{recursive:true});
  copyFileSync(file,join(dir,file));
}
assert.deepEqual(verify(dir),reference);

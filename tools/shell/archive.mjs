// Run once, against the published predecessor before mounting the next site.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {assets} from '../package-source/verify.mjs';
import {replace} from '../ready/lower.mjs';

const edges={},changes=new Map();
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
function change(path,transform){
  const blob=git('rev-parse','HEAD:'+path);
  assert.equal(git('hash-object',path),blob);
  const original=readFileSync(path,'utf8');
  edges[path]={blob,address:identity(original)};
  changes.set(path,transform(original));
}
change('tools/linear-use/delivery.mjs',s=>replace(s,"verifyDelivery('prism/package-source',true","verifyDelivery('prism/shell',true"));
change('tools/package-source/history.mjs',s=>replace(s,'prism/package-source/site.json','prism/shell/site.json'));
change('tools/package-source/verify.mjs',s=>
  "import {source as original,previousAssets} from '../shell/history.mjs';\n"+
  replace(replace(s,"[file,identity(readFileSync(file,'utf8'))]","[file,original(file)]"),
    "add('application',['source'],assets());","add('application',['source'],previousAssets);"));
writeFileSync('prism/shell/predecessor.json',JSON.stringify({edges,assets:assets()},null,2)+'\n',{flag:'wx'});
for(const [file,s] of changes)writeFileSync(file,s);

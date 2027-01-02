// Join the selected worker comparison with a separately observed UI run.
// Only commitments and dependency edges go to Console.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify} from './review.mjs';
import {path} from './admit.mjs';
import {read,graph,sources} from '../headers/verify.mjs';
import {seal} from '../graph-cost/protocol.mjs';
import {inspect} from '../package-source/verify.mjs';

export function application(platform,chat){
  const {shell,readerJoin}=platform;
  const {cache}=read('prism/shell','initial');
  assert.equal(chat.receipt,readerJoin.receipt);
  assert.deepEqual(chat.deployment,{cache,selected:readerJoin.selected,address:shell.address});
  assert.equal(chat.appCacheEntries,shell.files);
  assert.deepEqual(chat.certificate,read(path,'grant').certificate);
  inspect(chat);
  const observer=sources(['tools/platform/cache.mjs','tools/platform/pages.mjs','tools/reader-join/installed.mjs',
    'tools/reader-join/review.mjs','tools/package-source/chat.mjs','tools/package-source/verify.mjs',
    'tools/shell/trial.mjs','tools/shell/compile.mjs','tools/continuous/check-site.mjs','prism/fresh-request.json']);
  return graph([
    ['decision',[],{receipt:readerJoin.receipt,selected:readerJoin.selected}],
    ['application',[],{shell,cache,observer}],
    ['installed',['decision','application'],chat.deployment],
    ['offline',['installed'],chat]
  ]);
}
export async function installed(published,create=false){
  const platform=await qualify(published);
  const chat=read(path,'pages');
  assert.deepEqual(published(path+'/pages.json'),chat);
  if(!create)assert.deepEqual(published(path+'/installed.json'),read(path,'installed'));
  const receipt=await seal(path,'installed',application(platform,chat),create);
  const {activationMs,signatureMs,completionMs,external,modelRequests}=chat;
  return {...platform,installed:{receipt,activationMs,signatureMs,completionMs,external,modelRequests}};
}
if(import.meta.main){
  const p=await installed(file=>JSON.parse(readFileSync(file)),process.argv[2]==='issue');
  console.log(p.installed);
}

import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {replace} from '../ready/lower.mjs';
import {lower} from '../package-source/site.mjs';

export function specialize(root){
  lower(root);
  const src=join(root,'examples/main/.build/ui/apps/chat/src');
  function edit(file,head,changes){
    const path=join(src,file);
    let code=readFileSync(path,'utf8');
    for(const [previous,next] of changes)code=replace(code,previous,next);
    writeFileSync(path,head+'\n'+code);
  }
  copyFileSync('src/prism/activation-gate.mjs',join(src,'lib/activation-gate.mjs'));
  copyFileSync('src/prism/shell.mjs',join(src,'service-worker/shell.mjs'));
  const gate="import {application} from '../activation-gate.mjs';";
  edit('lib/hooks/use-pwa.svelte.ts',gate,[
    ["navigator.serviceWorker\n\t\t\t.register(swUrl, { type: 'module' })",
     "application.bind(navigator.serviceWorker, swUrl, { type: 'module' })"],
    ['if (r.installing || !navigator?.onLine) return;', 'if (!r.active || r.installing || !navigator?.onLine) return;']
  ]);
  edit('lib/wllama/ModelStart.svelte','',[
    ['<script lang="ts">','<script lang="ts">\n\t'+gate],
    ['await navigator.serviceWorker.ready;', 'await application.ready();'],
    ['if (await prepare(false) && active()) picker.click();',
     "pending=true;\n      if (await prepare(false) && active()) picker.click();"],
    ['} catch (e) { error=(e as Error).message; }\n  }',
     '} catch (e) { error=(e as Error).message; } finally { pending=false; }\n  }']
  ]);
  edit('service-worker/index.ts',"import {installShell} from './shell.mjs';",[
    ['const CACHE = PREFIX + version;', "const CACHE = PREFIX + version + '-' + __PRISM_RELEASE__.address;"],
    ["caches\n\t\t\t.open(CACHE)\n\t\t\t.then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))))",
      'installShell(__PRISM_RELEASE__,PRECACHE,CACHE,caches,request=>fetch(request))']
  ]);
}
if(import.meta.main)specialize(process.argv[2]);

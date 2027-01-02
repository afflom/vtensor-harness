import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import {placement} from '../../prism/obligations/volume.mjs';
import model from '../../prism/qwen.json' with {type:'json'};

// Compile a local-file acquisition boundary into the released chat application.
// The model, verifier, checkpoint stages, worker and math module are unchanged.
export function specialize(root){
  assert.equal(pin.relation,placement().key);
  assert.equal(model.root,pin.root);
  const base=join(root,'examples/main/.build/ui/apps/chat/src/lib/wllama');
  const read=name=>readFileSync(join(base,name),'utf8');
  const write=(name,content)=>writeFileSync(join(base,name),content);
  for(const file of ['image-source.mjs','volume.mjs'])copyFileSync('src/prism/'+file,join(base,file));
  function replace(source,from,to){
    assert.equal(source.split(from).length,2,from);
    return source.replace(from,()=>to);
  }
  function between(source,first,last,to){
    const start=source.indexOf(first),end=source.indexOf(last,start+first.length);
    assert(start>=0&&end>start);
    return replace(source,source.slice(start,end),to);
  }
  // This install already owns its static assets and isolation headers.
  // A service worker would duplicate the app under each loopback origin.
  const hook='../hooks/use-pwa.svelte.ts';
  const pwa=read(hook);
  assert(pwa.includes('.register(swUrl,'));
  const local=between(pwa,'$effect(() => {','/** Settles once','');
  assert(!local.includes('.register(swUrl,'));
  write(hook,local);
  const server='wllama-server.ts';
  let s=read(server);
  s=replace(s,'type Model, ModelManager, Wllama','type Model, Wllama');
  s=replace(s,'private modelManager!: ModelManager;', 'private image?: Model;');
  s=replace(s,'this.modelManager ??= new ModelManager();\n\t\t\treturn this.modelManager.getModels();',
    'return this.image ? [this.image] : [];');
  s=between(s,'async download(id:', 'cancelDownload(id:',`async mount(image: File, parent: unknown) {
    const preset = deployment.defaultModel;
    if(this.loadPromise || this.loadingId || this.loadedId || this.downloads.size) throw Error('Prism is busy');
    const abort = new AbortController();
    this.downloads.set(preset.id,abort);
    try {
      await telemetry().run('volume.mount',async op=>{
        await this.check('cache',{},op);
        const source = await imageSource(preset,image,pin,async (name,signal)=>{
          const response=await fetch(new URL(name,document.baseURI),{mode:'same-origin',redirect:'error',signal});
          if(!response.ok)throw Error('Missing Prism image metadata');
          return response.blob();
        },abort.signal);
        op.bytes(pin.catalogBytes+pin.headerBytes);
        this.image=source as unknown as Model;
      },parent);
      await this.refresh();
    }finally{this.downloads.delete(preset.id);}
  }

  `);
  s=replace(s,"await telemetry().run('cache.remove', () => entry.cached!.remove());",
    "await telemetry().run('volume.detach', async () => { this.image=undefined; });");
  s=replace(s,"'Open New chat and download ' + id + ' first.'","'Open the Prism image in New chat first.'");
  assert(!/modelManager|downloadModel/.test(s));
  write(server,"import {imageSource} from './image-source.mjs';\nconst pin="+JSON.stringify(pin)+";\n"+s);
  const start='ModelStart.svelte';
  let ui=read(start);
  ui=replace(ui,'deployment, formatBytes, startModel','deployment, formatBytes');
  ui=between(ui,'const key =','const id =','');
  ui=between(ui,'let progress =','let pending =','let picker: HTMLInputElement;\n\t');
  ui=between(ui,'// GitHub Pages','return () => { mounted = false;',`async function activate(file?: File) {
    if (pending || !active()) return;
    pending=true;
    error='';
    try {
      if (!crossOriginIsolated || typeof SharedArrayBuffer === 'undefined')
        throw Error('Open Prism using the included local launcher.');
      await telemetry().run('model.start',async parent=>{
        if(file) await server.mount(file,parent);
        if(active()) await server.load(id,parent);
      });
    } catch(e) {
      error=(e as Error).message;
    } finally {pending=false;}
  }

  onMount(() => {
    mounted = true;
    wllamaStore.start();
    `);
  ui=replace(ui,"\timport { needsSharedMemory } from './weight-reader.mjs';\n","");
  ui=between(ui,'{:else if progress >= 0}',"{:else if model?.status === 'loaded'}",'');
  const status='<p>{model?.cached ?';
  assert.equal(ui.split(status).length,2);
  ui=ui.slice(0,ui.indexOf(status))+`<p>Verifying and loading the image on this device…</p>
  {:else}
    <p>Choose prism.img from the Prism folder. The model stays on this device.</p>
    <p>{formatBytes(preset.size)} · {preset.context.toLocaleString()} context tokens</p>
  {/if}
</div>
<input hidden type="file" bind:this={picker} onchange={()=>{
  const file=picker.files?.[0];
  picker.value='';
  if(file) void activate(file);
}} />
{#if !pending && model?.status !== 'loading' && model?.status !== 'loaded'}
  <div class="mt-4 flex flex-wrap justify-center gap-2">
    {#if model?.cached && !error}
      <Button disabled={wllamaStore.busy} onclick={()=>activate()}>Load Prism</Button>
    {/if}
    <Button disabled={wllamaStore.busy} onclick={()=>picker.click()}>Open Prism image</Button>
  </div>
{/if}
`;
  assert(!/download|startModel|advisory|progress/i.test(ui));
  write(start,ui);
  const card='components/WllamaModelCard.svelte';
  write(card,replace(replace(replace(read(card),'Open chat to download','Open image in chat'),
    'Remove this model from the cache?', 'Detach this image from Prism?'),'Remove from the cache','Detach image'));
}
if(import.meta.main)specialize(process.argv[2]);

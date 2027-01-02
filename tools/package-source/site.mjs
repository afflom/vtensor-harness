// Lower the package grant into the same model snapshot consumed by the
// existing loader. The numerical worker and download contract are unchanged.
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {replace} from '../ready/lower.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import {placement} from '../../prism/obligations/volume.mjs';
import model from '../../prism/qwen.json' with {type:'json'};
import {worker} from '../demand/outcomes.mjs';
import release from '../../prism/worker.json' with {type:'json'};

export function lower(root){
  assert.deepEqual(worker(root),release);
  assert.equal(pin.relation,placement().key);
  assert.equal(pin.root,model.root);
  const dir=join(root,'examples/main/.build/ui/apps/chat/src/lib/wllama');
  for(const name of ['volume.mjs','image-source.mjs','package-source.mjs'])
    copyFileSync('src/prism/'+name,join(dir,name));
  function edit(file,...edits){
    const path=join(dir,file);
    let s=readFileSync(path,'utf8');
    for(const [from,to] of edits)s=replace(s,from,to);
    writeFileSync(path,s);
  }
  const mount=`async mount(files: File[], active: () => boolean, parent: unknown) {
    await this.ready;
    const preset = deployment.defaultModel;
    const id = preset.id;
    const entry = this.getModel(id);
    if (!active()) return;
    if (!entry || entry.cached || this.loadPromise || this.loadingId || this.loadedId || this.downloads.size)
      throw Error('Prism is busy or already has a model');
    const abort = new AbortController();
    this.downloads.set(id,abort);
    try {
      const source = await telemetry().run('volume.mount',async op=>{
        await this.check('cache',{},op);
        const result = await packageSource(preset,files,pin,abort.signal);
        op.bytes(pin.headerBytes+pin.catalogBytes);
        return result as unknown as Model;
      },parent);
      abort.signal.throwIfAborted();
      if (!active()) return;
      if (this.getModel(id)?.cached) throw Error('Model already present');
      this.image = source;
      try {
        await this.refresh();
        if (!active()) return;
        await this.load(id,parent);
      } finally {
        if (this.image === source && this.loadedId !== id) {
          this.image = undefined;
          await this.refresh();
        }
      }
    } finally { this.downloads.delete(id); }
  }

  `;
  edit('wllama-server.ts',
    ["import { type Model, ModelManager, Wllama }", "import {packageSource} from './package-source.mjs';\nconst pin="+JSON.stringify(pin)+";\nimport { type Model, ModelManager, Wllama }"],
    ['cached?: Model;', 'cached?: Model;\n\tlocalImage?: boolean;'],
    ['private modelManager!:', 'private image?: Model;\n\tprivate modelManager!:'],
    ['const cached = cachedModels.find','const cached = this.image ?? cachedModels.find'],
    ['id, url, size, cached, tools,','id, url, size, cached, localImage: !!this.image, tools,'],
    ['async download(id:',mount+'async download(id:'],
    ["await telemetry().run('cache.remove', () => entry.cached!.remove());",
     `if(entry.localImage){
      if(this.image !== entry.cached || this.loadPromise) throw Error('Image is busy or detached');
      await telemetry().run('volume.detach',async()=>{ this.image=undefined; });
    } else await telemetry().run('cache.remove', () => entry.cached!.remove());`],
    ['The weights are cached. ', '']);
  edit('components/WllamaModelCard.svelte',
    ["confirm('Remove this model from the cache?', model.url", "confirm(model.localImage ? 'Detach this image from Prism?' : 'Remove this model from the cache?', model.localImage ? 'Your files stay on this device.' : model.url"],
    ['title="Remove from the cache"',`title={model.localImage ? 'Detach image' : 'Remove from the cache'}`]);
  const picker=`let picker: HTMLInputElement;
  async function chooseFolder() {
    if (pending || !active()) return;
    error='';
    try {
      if (await prepare(false) && active()) picker.click();
    } catch (e) { error=(e as Error).message; }
  }
  async function openFolder() {
    const files=Array.from(picker.files ?? []);
    picker.value='';
    if(!files.length || pending || !active()) return;
    pending=true;
    error='';
    try {
      await telemetry().run('model.start', parent=>server.mount(files,active,parent));
    } catch(e) {
      if ((e as Error).name !== 'AbortError') error=(e as Error).message;
    } finally { pending=false; }
  }

  `;
  edit('ModelStart.svelte',
    ['async function start(approved:',picker+'async function start(approved:'],
    ['<h1 class=', '<input hidden type="file" webkitdirectory bind:this={picker} onchange={openFolder} />\n<h1 class='],
    ['Requires \' + downloadSize + \' of storage plus memory for inference.', 'Open a Prism browser folder or download \' + downloadSize + \'.'],
    ['<Button disabled={wllamaStore.busy} onclick={() => start(true)}>',
     `{#if !model?.cached}
        <Button variant="outline" disabled={wllamaStore.busy} onclick={chooseFolder}>Open Prism folder</Button>
      {/if}
      <Button disabled={wllamaStore.busy} onclick={() => start(true)}>`]);
}
if(import.meta.main)lower(process.argv[2]);

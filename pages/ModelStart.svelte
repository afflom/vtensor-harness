<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { modelsStore } from '#lib/stores/index.ts';
	import { getWllamaServer } from './wllama-server';
	import { wllamaStore } from './store.svelte';
	import { needsSharedMemory } from './weight-reader.mjs';
	import { telemetry } from './telemetry.mjs';
	import { deployment, formatBytes, startModel } from './startup.mjs';

	const preset = deployment.defaultModel!;
	const key = 'vtensor-start:' + location.pathname + ':' + preset.url;
	const id = preset.id;
	const server = getWllamaServer();
	let model = $derived(wllamaStore.models.find(m => m.url === preset.url));
	let progress = $derived(model?.downloadProgress ?? -1);
	let downloadSize = $derived(formatBytes(model?.size ?? preset.size));
	let advisory = $state(false);
	let pending = $state(false);
	let error = $state('');
	let mounted = false;
	const active = () => mounted && modelsStore.selectedModelId === id;

	// GitHub Pages cannot set COOP/COEP on the first navigation. Only reload
	// after the app worker is ready, and consume the intent once on return.
	async function prepare(download: boolean) {
		if (!needsSharedMemory(model?.size ?? preset.size, { n_threads: server.getLoadParams().nThreads ?? navigator.hardwareConcurrency })) return true;
		if (crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined') return true;
		if (!navigator.serviceWorker || navigator.serviceWorker.controller) {
			throw new Error(id + ' needs shared memory. Enable service workers and reload.');
		}
		await navigator.serviceWorker.ready;
		if (active()) {
			sessionStorage.setItem(key, download ? 'download' : 'load');
			location.reload();
		}
		return false;
	}

	async function start(approved: boolean) {
		if (pending) return;
		pending = true;
		error = '';
		try {
			await telemetry().run('model.start', (parent) => startModel(server, preset, {
				approved, prepare, active, storage: navigator.storage, parent,
				advise: () => { advisory = true; }
			}));
		} catch (e) {
			if ((e as Error).name !== 'AbortError') error = (e as Error).message || 'Could not start ' + id;
		} finally {
			pending = false;
		}
	}

	onMount(() => {
		mounted = true;
		wllamaStore.start();
		const intent = sessionStorage.getItem(key);
		sessionStorage.removeItem(key);
		if (intent && !crossOriginIsolated) {
			error = 'Shared memory is unavailable. Reload in a supported browser.';
		} else {
			void start(intent === 'download');
		}
		return () => { mounted = false; };
	});
</script>

<h1 class="mb-2 text-heading tracking-tight md:text-display">{preset.title}</h1>
<div class="text-muted-foreground text-sm" aria-live="polite">
	{#if error}
		<p class="mx-auto max-w-lg break-words text-destructive">{error}</p>
	{:else if progress >= 0}
		<p>Downloading {id} · {(progress * 100).toFixed(1)}% of {downloadSize}</p>
		{#if advisory}<p>Browser storage may be limited. Keep enough disk space free.</p>{/if}
		<progress class="mt-2 w-60" value={progress} max="1" aria-label="Model download"></progress>
	{:else if model?.status === 'loaded'}
		<p>{id} · Running locally · {server.getRuntimeInfo()?.nCtx.toLocaleString()} context tokens</p>
	{:else if pending || model?.status === 'loading'}
		<p>{model?.cached ? 'Verifying and loading ' + id + ' on this device…' : 'Preparing the browser…'}</p>
	{:else}
		<p>{preset.source} · {preset.context.toLocaleString()} context tokens</p>
		<p>Runs locally. {model?.size ? 'Requires ' + downloadSize + ' of storage plus memory for inference.' : 'Check available storage before downloading.'}</p>
	{/if}
</div>
{#if model?.status !== 'loaded'}
	<div class="mx-auto mt-4 flex max-w-xl flex-wrap items-center justify-center gap-2">
		{#if progress >= 0}
			<Button variant="outline" onclick={() => server.cancelDownload(id)}>Cancel download</Button>
		{:else if !pending && model?.status !== 'loading'}
			<Button disabled={wllamaStore.busy} onclick={() => start(true)}>{model?.cached ? 'Load ' + id : 'Download & start · ' + downloadSize}</Button>
		{/if}
	</div>
{/if}

<div class="mt-4 flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground">
	<a class="underline underline-offset-4" href={preset.download}>Download local API · {preset.platform}</a>
	<a class="underline underline-offset-4" href={preset.download + '.sha256'}>SHA-256</a>
</div>

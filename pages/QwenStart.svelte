<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { goto } from '#lib/utils/navigation.ts';
	import { resolve } from '$app/paths';
	import { ROUTES } from '#lib/constants/index.ts';
	import { modelsStore } from '#lib/stores/index.ts';
	import { getWllamaServer } from './wllama-server';
	import { wllamaStore } from './store.svelte';
	import { QWEN_ID, downloadSize, startQwen } from './startup.mjs';

	const key = 'vtensor-start:' + location.pathname;
	const server = getWllamaServer();
	let model = $derived(wllamaStore.models.find(m => m.id === QWEN_ID));
	let progress = $derived(model?.downloadProgress ?? -1);
	let pending = $state(false);
	let error = $state('');
	let mounted = false;
	const active = () => mounted && modelsStore.selectedModelId === QWEN_ID;

	// GitHub Pages cannot set COOP/COEP on the first navigation. Only reload
	// after the app worker is ready, and consume the intent once on return.
	async function prepare(download: boolean) {
		if (crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined') return true;
		if (!navigator.serviceWorker || navigator.serviceWorker.controller) {
			throw new Error('Qwen needs shared memory. Enable service workers and reload, or choose a smaller model.');
		}
		const ready = await Promise.race([
			navigator.serviceWorker.ready,
			new Promise(resolve => setTimeout(() => resolve(null), 30000))
		]);
		if (!ready) throw new Error('Browser setup timed out. Check your connection and retry.');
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
			await startQwen(server, { approved, prepare, active, storage: navigator.storage });
		} catch (e) {
			if ((e as Error).name !== 'AbortError') error = (e as Error).message || 'Could not start Qwen.';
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
			error = 'Shared memory is unavailable. Reload in a supported browser or choose a smaller model.';
		} else {
			void start(intent === 'download');
		}
		return () => { mounted = false; };
	});
</script>

<h1 class="mb-2 text-heading tracking-tight md:text-display">What are we coding?</h1>
<div class="text-muted-foreground text-sm" aria-live="polite">
	{#if error}
		<p class="mx-auto max-w-lg break-words text-destructive">{error}</p>
	{:else if progress >= 0}
		<p>Downloading {QWEN_ID} · {(progress * 100).toFixed(1)}% of {downloadSize}</p>
		<progress class="mt-2 w-60" value={progress} max="1" aria-label="Model download"></progress>
	{:else if model?.status === 'loaded'}
		<p>{QWEN_ID} · Running locally</p>
	{:else if pending || model?.status === 'loading'}
		<p>{model?.cached ? 'Loading Qwen from this device…' : 'Preparing the browser…'}</p>
	{:else}
		<p>{QWEN_ID} · Coding assistant</p>
		<p>Runs locally and needs substantial memory and {downloadSize} of storage.</p>
	{/if}
</div>
{#if model?.status !== 'loaded'}
	<div class="mt-4 flex flex-wrap items-center justify-center gap-2">
		{#if progress >= 0}
			<Button variant="outline" onclick={() => server.cancelDownload(QWEN_ID)}>Cancel download</Button>
		{:else if !pending && model?.status !== 'loading'}
			<Button onclick={() => start(true)}>{model?.cached ? 'Load Qwen' : 'Download & start · ' + downloadSize}</Button>
		{/if}
		<Button variant="ghost" onclick={() => goto(resolve(ROUTES.MODELS))}>Other models</Button>
	</div>
{/if}

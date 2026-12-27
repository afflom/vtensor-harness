import graph from '../../prism/harness-model.json' with { type: 'json' };
import manifest from '../../prism/qwen.json' with { type: 'json' };
import { address } from './admission.mjs';
import { equalKappa } from './simd.mjs';
import { verifyExtents } from './extents.mjs';
import catalog from '../../prism/experts.json' with { type: 'json' };

const { identity, execution, runtime } = graph.facets.desiredState;
const { root, shards } = manifest;
if (!equalKappa(address(manifest), identity.manifestKappa) ||
    !equalKappa(address(shards.map(({bytes,kappa}) => ({bytes,kappa}))), root) ||
    !shards.length || !shards.every(s => Number.isSafeInteger(s.bytes) && s.bytes > 0 &&
      new URL(s.url).protocol === 'https:')) throw Error('Unbound Qwen release');

export const product = Object.freeze({
  download: new URL('v' + graph.version + '/' + runtime.native.artifact, identity.distribution).href,
  platform: graph.facets.api.native.os.replace(/^./, c => c.toUpperCase()) + ' ' + graph.facets.api.native.arch,
  title: graph.title, id: identity.name, version: graph.version,
  root, shards, catalog: execution.paging.catalog, source: manifest.source, context: manifest.context, architecture: manifest.architecture,
  size: shards.reduce((n,s) => n + s.bytes, 0), url: shards[0].url,
  systemPrompt: manifest.systemPrompt, paging: execution.paging.profile,
  modalities: [], tools: manifest.tools, thinking: manifest.thinking
});

export function applyPrompt(messages) {
  if (!Array.isArray(messages) || !messages.length) throw Error('Expected a nonempty messages array');
  if (!messages.some(m => m.role === 'system' || m.role === 'developer')) {
    messages.unshift({ role: 'system', content: product.systemPrompt });
  }
}

// Normalize the actual request before either host derives its input identity.
// The chat template otherwise opens a reasoning section even on short prompts.
export function prepareChat(body) {
  applyPrompt(body.messages);
  const kwargs = body.chat_template_kwargs ?? {};
  if (typeof kwargs !== 'object' || Array.isArray(kwargs)) throw Error('Invalid chat template options');
  if (Object.hasOwn(kwargs, 'enable_thinking')) {
    if (typeof kwargs.enable_thinking !== 'boolean') throw Error('Invalid thinking selection');
    return;
  }
  if (body.reasoning_effort != null || body.thinking_budget_tokens != null ||
      kwargs.reasoning_effort != null || kwargs.thinking_budget != null) return;
  body.chat_template_kwargs = { ...kwargs, enable_thinking: execution.sequence.chat.defaultThinking };
}

// Reuse the same immutable Blobs for verification, splitting and demand reads.
export async function verifiedSnapshot(cached, signal) {
  if (cached.url !== product.url || cached.size !== product.size || cached.mmprojUrl) {
    throw Error('Unexpected Qwen cache entry');
  }
  const blobs = await cached.open();
  if (blobs.length !== shards.length || cached.files.length !== shards.length) throw Error('Unexpected Qwen shard count');
  for (const [i, shard] of shards.entries()) {
    if (cached.files[i].metadata.originalURL !== shard.url || blobs[i].size !== shard.bytes) throw Error('Wrong Qwen shard extent');
  }
  const extents = await verifyExtents(blobs, catalog, {
    root, count:manifest.geometry.expert_count, catalog: product.catalog
  }, signal);
  return { ...extents, files: cached.files, size: cached.size, open: async () => blobs, root };
}

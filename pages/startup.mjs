// wllama expands the first GGUF URL to both shards and checks the full cache.
export const QWEN_ID = 'Qwen4-35B-A3B';
export const QWEN = {
  repo: 'qmint-ai/Qwen4-35B-A3B-GGUF',
  url: 'https://huggingface.co/qmint-ai/Qwen4-35B-A3B-GGUF/resolve/31042fdb397e7edf2b49b8b0c43090049da62250/QM-IQ3_S-1bitPLE/Qwen4-35B-A3B-QM-IQ3_S-1bitPLE-00001-of-00002.gguf',
  size: 15663161472 + 2880064704,
  modalities: [],
  tools: false,
  thinking: true
};
export const downloadSize = (QWEN.size / 1e9).toFixed(2) + ' GB';

export function applyCodingDefault(id, messages) {
  if (id !== QWEN_ID || !Array.isArray(messages) ||
      messages.some(m => m.role === 'system' || m.role === 'developer')) return;
  messages.unshift({
    role: 'system',
    content: 'You are a coding assistant. Help the user write, understand, debug and test code. Follow the conventions of their project. State important assumptions and distinguish suggested tests from tests you ran.'
  });
}

export async function startQwen(server, { approved, prepare, active, storage }) {
  await server.getModels();
  const model = server.getModel(QWEN_ID);
  if (!active() || !model || model.status !== 'unloaded' || model.downloadProgress >= 0) return;
  if (!model.cached) {
    if (!approved) return;
    const estimate = await storage?.estimate?.().catch(() => null);
    if (estimate && estimate.quota - estimate.usage < QWEN.size) {
      throw new Error('Qwen needs ' + downloadSize + ' of free browser storage. Free up space or choose a smaller model.');
    }
  }
  if (!active() || !(await prepare(!model.cached)) || !active()) return;
  if (!model.cached) await server.download(QWEN_ID);
  // A download can outlive the view. Never displace a model the user switched to.
  if (active() && server.getModel(QWEN_ID)?.cached) await server.load(QWEN_ID);
}

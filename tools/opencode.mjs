// Print only Prism's entries. The user's other providers and agents stay private.
import { posix } from 'node:path';
import { product } from '../src/prism/qwen.mjs';
import { target } from '../src/native/api.mjs';

const { id, title, context, systemPrompt, thinking } = product;
const baseURL = new URL(posix.dirname(target.routes.models), 'http://' + target.host + ':' + target.port);
const tools=target.protocols.tools.includes('function');
if (!target.routes.chat.startsWith(baseURL.pathname + '/')) throw Error('Unexpected Prism chat contract');
const config = {
  default_agent: 'prism',
  model: id + '/' + id,
  providers: {
    [id]: {
      name: title, package: '@opencode/ai/providers/openai-compatible',
      settings: { baseURL: baseURL.href, headerTimeout: false },
      models: {
        [id]: {
          name: title,
          capabilities: { tools, input: ['text'], output: ['text'], reasoning: { supported: thinking } },
          limit: { context, output: context }
        }
      }
    }
  },
  agents: {
    prism: {
      mode: 'primary', permissions: [{action:'*',resource:'*',effect:'deny'}],
      model: id + '/' + id, system: systemPrompt, description: title
    }
  }
};
console.log(JSON.stringify(config, null, 2));

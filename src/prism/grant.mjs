import { address, debit, modelKappa, operation } from './admission.mjs';
import { contextPolicy, outputPlan } from './context.mjs';
import { isLabel } from '../../node_modules/prism-code/src/uorc.mjs';

// A sequence owns its grant until the consumer completes or cancels. The
// model identity never depends on which of its pages have become resident.
export function sequenceGrants(weights, budget) {
  if (!isLabel(6, weights)) throw Error('Missing weight identity');
  const running = new Set();
  return (request, context, finish) => {
    const input = address({ modelKappa, weights, request });
    if (running.has(input)) throw Error('This computation is already running');
    if (running.size >= contextPolicy.parallelSequences) throw Error('No free Qwen sequence');
    const step = operation();
    step('admit');
    const { units, limit, maxTokens } = outputPlan(request, context, budget);
    debit('computeUnits', limit, units);
    step('transfer');
    step('compute');
    running.add(input);
    let released = false;
    return { units, maxTokens, release() {
      if (released) throw Error('Sequence already released');
      released = true;
      step('release');
      running.delete(input);
      return finish?.();
    } };
  };
}

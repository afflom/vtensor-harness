import {conversations} from './conversation.mjs';
import {answer,outcomeContract} from './fulfillment.mjs';
import {providerScope,executionScope,bindLifecycle} from './execution.mjs';
import contract from '../../prism/computation.json' with {type:'json'};
const settlement=bindLifecycle(contract);
import { checkHost,sequenceCapability } from './provider.mjs';
import { address, debit, modelKappa, operation, checkpointKappa } from './admission.mjs';
import { contextPolicy, outputPlan } from './context.mjs';
import { isLabel } from '../../node_modules/prism-code/src/uorc.mjs';
import graph from '../../prism/harness-model.json' with { type: 'json' };

const { sequence } = graph.facets.desiredState.execution;
const count = n => Number.isSafeInteger(n) && n >= 0;

// The agent and its loopback provider must derive exactly the same request.
// A different sampler or template is a different computation.
export function agentRequest(model, messages, format) {
  if(format!==undefined && (format?.type!=='json_object'||Object.keys(format).length!==1))
    throw Error('Unsupported agent output contract');
  return {model, messages, ...(format?{response_format:format}:{}), stream:true, temperature:0,
    stream_options:{include_usage:true}, chat_template_kwargs:{enable_thinking:false}};
}

function charges(value, context, units) {
  const { prompt_tokens: prompt, completion_tokens: generated, total_tokens: total } = value;
  const cached = value.prompt_tokens_details?.cached_tokens ?? null;
  if (!count(prompt) || !count(generated) || (total != null && total !== prompt + generated) ||
      (cached !== null && (!count(cached) || cached > prompt))) throw Error('Invalid Qwen usage');
  debit('computeUnits', context, prompt);
  const remaining = debit('computeUnits', units, generated);
  return { prompt, cached, prefill: cached === null ? null : prompt - cached, generated, remaining };
}

// One active lease per admitted sequence. The provider confirms delivery with
// its first valid output frame. Only its terminal reply can confirm compute.
export function sequenceGrants(weights, budget, provider = sequence.defaultProvider, activation) {
  const binding = activation === undefined ? {} : {providerKappa:checkHost(activation,provider,weights)};
  if (!isLabel(6, weights)) throw Error('Missing weight identity');
  const capability=sequenceCapability(provider);
  const disclose=conversations(weights);
  const running = new Set();
  const scope=providerScope();
  scope.step('bind');
  // Derive the same address for lookup and admission. Preparing a job
  // doesn't start a sequence or charge a second evaluation for a receipt.
  function prepare(request, context, measure, obligation, graphOf=disclose) {
    const { units, limit, maxTokens } = outputPlan(request, context, budget);
    debit('computeUnits', limit, units);
    const operands=graphOf(request);
    const input=address({modelKappa,weights,provider,...binding,context,demand:operands.demand});
    const contract=obligation??outcomeContract(request);
    return { input, operands, admit: () => admit(input, context, units, maxTokens, measure,contract,operands) };
  }
  function admit(input, context, units, maxTokens, measure,contract,operands) {
    if (running.has(input)) throw Error('This computation is already running');
    if (running.size >= contextPolicy.parallelSequences) throw Error('No free Qwen sequence');
    const advance = operation();
    const events = [];
    let observer;
    let state = graph.facets.uml.initialState;
    function step(event) {
      state = graph.facets.uml.states[advance(event)];
      events.push(event);
      observer?.transition(event);
    }
    step('admit');
    scope.step('open');
    scope.step('dispatch');
    const settlementEvents=[];
    const verification=executionScope(settlement,event=>settlementEvents.push(event));
    for(const event of ['bind','plan','admit']) verification.step(event);
    running.add(input);
    let result = null, reason = null, usage = null, receipt;
    const output=answer(contract);
    let chunks = 0;
    function chunk(value) {
      if (receipt || usage || value?.error || !Array.isArray(value?.choices) || value.choices.length > 1) {
        throw Error('Unexpected Qwen frame');
      }
      const choice = value.choices[0];
      if (choice) {
        const data = choice.delta ?? choice.message;
        const text = typeof choice.text === 'string';
        if (reason || (choice.index != null && choice.index !== 0) || (!text &&
            (!data || typeof data !== 'object' || Array.isArray(data)))) throw Error('Unexpected Qwen choice');
        const terminal = choice.finish_reason;
        if (terminal != null && !sequence.finishReasons.includes(terminal)) throw Error('Unknown Qwen finish reason');
        output.append(text?choice.text:data.content,data);
        result = address({ previous: result, choice });
        if (!chunks++) step('transfer');
        if (terminal != null) {
          reason = terminal;
          // Check an effect or structured answer before forwarding the
          // terminal frame. Usage and resource settlement remain mandatory.
          if(contract.resolve)output.complete(reason);
        }
      } else if (!value.usage) throw Error('Empty Qwen frame');
      if (value.usage != null) {
        if (!reason) throw Error('Premature Qwen usage');
        usage = charges(value.usage, context, units);
      }
    }
    function confirm(costs = measure?.()) {
      if (costs?.unconfirmed) throw Error('Unconfirmed Qwen views');
      if (!reason || !usage || !chunks) throw Error('Incomplete Qwen result');
      output.complete(reason);
    }
    function finish(outcome) {
      if (receipt) throw Error('Sequence already released');
      if (!Object.hasOwn(sequence.terminals, outcome)) throw Error('Invalid sequence outcome');
      const costs = measure?.() ?? null;
      if (outcome === 'ok') {
        // This verifies the stream contract only. No claim of numerical
        // equivalence or cross-provider replay follows from a stream.
        if (reason && usage && chunks && verification.state==='Running') verification.step('witness');
        confirm(costs);
        if (!isLabel(6,result)) throw Error('Invalid stream witness');
        verification.step('verify');
        step('compute');
      }
      step(sequence.terminals[outcome][state]);
      if (outcome==='ok') {
        scope.step('confirm');
        scope.step('finish');
      } else {
        scope.step(outcome==='cancelled'?'revoke':'reject');
        verification.step(verification.state==='Witnessed'?'mismatch':'cancel');
      }
      scope.step(costs?.unconfirmed?'invalidate':'idle');
      verification.step(outcome==='ok'?'settle':'discard');
      running.delete(input);
      const body = { type: sequence.receipt, modelKappa, checkpointKappa, weights, provider, ...binding, input,
        result, reason, outcome, events, units, usage, chunks, costs,
        fulfillment:output.finish(outcome==='ok'),
        verification:Object.freeze({operation:capability.operation,modelKappa:settlement.modelKappa,
          program:capability.program,admission:capability.admission,guest:capability.guest,
          scope:sequence.confirmation,events:Object.freeze(settlementEvents)}) };
      Object.freeze(events);
      if (usage) Object.freeze(usage);
      if (costs) Object.freeze(costs);
      receipt = Object.freeze({ ...body, kappa: address(body) });
      return receipt;
    }
    return {
      units, maxTokens, chunk, confirm: () => confirm(), finish,
      get state() { return state; },
      get receipt() { return receipt; },
      // The execution owns its lease even if OTel export is disabled.
      observe(span) {
        if (receipt || observer || chunks) throw Error('Invalid Qwen observer lifetime');
        if (activation) span.provider(activation);
        span.operands?.(operands);
        span.grant({ units });
        observer = span;
        observer.transition(events[0]);
        return {
          chunk(value) { chunk(value); span.chunk(value); },
          confirm: () => confirm(),
          end(outcome = 'ok') {
            if (receipt) return receipt;
            try {
              const record = finish(outcome);
              span.settlement(record,output.verificationMicros);
              return record;
            } finally {
              if (!receipt) span.settlement(finish('error'),output.verificationMicros);
              span.end(receipt.outcome);
            }
          }
        };
      }
    };
  }
  const reserve = (request, context, measure) => prepare(request, context, measure).admit();
  return Object.assign(reserve, { prepare });
}

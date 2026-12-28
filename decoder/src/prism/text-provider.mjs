// All host-specific work stops at the authenticated synchronous checkpoint
// lease, executable bytes and physical capacity. No reference data is input.
import {identity} from './intent.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {authenticatedHeaders,interpret} from './gguf-model.mjs';
import {lexicon} from './lexicon.mjs';
import {product} from './qwen.mjs';
import {bindQwenText} from './trunk.mjs';
import {encodedArithmetic} from './transition.mjs';
import {nonlinearLaws} from './activation-graph.mjs';
import {readouts} from './readouts.mjs';
import {completion} from './completion.mjs';
import dictionary from '../../prism/lexicon.json' with {type:'json'};
import evidence from '../../prism/text-binding.json' with {type:'json'};

function check(ok){if(!ok)throw Error('Unbound text provider');}
async function bind(files){
  const headers=await authenticatedHeaders(files);
  const spec=interpret(headers);
  const vocabulary=lexicon(headers[0].header,dictionary.ends);
  check(vocabulary.binding===dictionary.binding&&vocabulary.bytes===dictionary.tableBytes&&
    vocabulary.count===dictionary.count&&
    vocabulary.count===spec.operands.find(w=>w.name==='token_embd.weight')?.shape[1]);
  const sequence=bindQwenText(spec,files.bind(spec.operands),encodedArithmetic,nonlinearLaws);
  check(sequence.greedy.binding===evidence.binding);
  return {sequence,vocabulary};
}

// Local comparison scope. Each request starts its own sequence while the
// verified vocabulary and executable weight representations stay resident.
export async function openTextProvider({files,module,activation,capacity,telemetry}){
  try{
    check(dictionary.source===product.root&&Number.isSafeInteger(capacity));
    check(kappa(module)===evidence.wasm&&kappa(activation)===evidence.activation);
    const {sequence,vocabulary}=await bind(files);
    const reserved=vocabulary.bytes+files.stats().scratchBytes;
    check(capacity>reserved);
    const family=readouts(sequence,[files]);
    const {relation,bindings,provider,receipt}=evidence;
    check(family.relation===relation&&identity(family.coverage.demands)===identity(bindings)&&
      family.describe(module,activation)===provider);
    const known=new Map(bindings.map(r=>[r.binding,r.requirements]));
    const host=family.calibrate({module,activation,capacity:capacity-reserved},r=>{
      check(r.scope==='comparison'&&r.provider===provider&&known.get(r.binding)===r.requirements);
      return {...r,signal:files.signal,receipt};
    },files.signal);
    // Checkpoint classes partition the bytes delivered by this source.
    // Authentication edges are included in first encounters.
    function measure(){
      const s=files.stats(),{rows}=host.stats();
      const {rank}=rows;
      return {rank_startup_micros:rank.startupMicros,rank_sustained_micros:rank.observedMicros,
        rank_reprobes:rank.reprobes,rank_calibration_micros:rank.calibrationMicros,
        rank_verification_micros:rank.verificationMicros,rank_delayed:rank.delayed,
        rank_opportunity_micros:rank.opportunityMicros,rank_inherited_reads:rank.inheritedReads,
        rank_inherited_bytes:rank.inheritedBytes,rank_direct:rank.direct,rank_probes:rank.probes,rank_published:rank.published,
        rank_reads:rank.reads,rank_declined:rank.declined,rank_direct_micros:rank.directMicros,
        rank_publication_micros:rank.publishMicros,rank_read_micros:rank.readMicros,
        rank_growth_declined:rank.growthDeclined,rank_margin_declined:rank.marginDeclined,
        rank_expansions:rank.expansions,rank_growth_micros:rank.growthMicros,
        rank_placement_micros:rank.placementMicros,rank_claimed_bytes:rank.claimedBytes,
        rank_released_bytes:rank.releasedBytes,rank_source_released_bytes:rank.sourceBytesReleased,
        transport_bytes:s.transportBytes,fixed_bytes:s.fixedBytes,
        routed_bytes:s.verifiedLeafBytes,fixed_reread_bytes:s.fixedHitBytes,
        routed_reread_bytes:s.reuseProofBytes,authentication_bytes:s.authenticationBytes,
        io_micros:s.ioMicros,verification_micros:s.verificationMicros,
        direct_bytes:rows.directBytes,staged_bytes:rows.stagedBytes,
        avoided_bytes:rows.avoidedBytes,activation_bytes_saved:rows.activationBytesAvoided};
    }
    const stream=completion(host,vocabulary,telemetry,measure);
    return Object.freeze({...stream,provider,receipt,capacity,reserved,
      stats:()=>({...host.stats(),storage:files.stats()}),
      close(){host.close();files.close();}});
  }catch(error){files.close();throw error;}
}

// Bind the admitted numerical witnesses once in the shared provider.
// The generated binding reuses the complete row ABI, clock, comparisons,
// rank publication and reduction from the qualified source.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {admitted,witnesses} from './demand.mjs';

export function lower(source=admitted()){
  const plan=witnesses(source);
  const {programs,incumbent}=plan;
  const n=programs.length;
  const names=['bindings','publishes','admissionMicros','pending',...programs];
  const parts=source.split('extern "C" void prism_quoted_tile');
  assert.equal(parts.length,2);
  const [declarations,body]=parts;
  const [signature]=body.split('    using shape');
  const between=(start,end)=>{
    const a=body.indexOf(start),b=body.indexOf(end,a);
    assert(a>=0&&b>a);
    return body.slice(a,b);
  };
  const apply=between('    auto apply','    auto it = quotes');
  const measured=between('    std::vector<float> check','    double a = measure');
  const ranks=between('    // Time whole tiles','    // The measured result');
  const prices=programs.map((name,i)=>'    shared.price['+i+']=measure('+name+','+
    (name===incumbent?'out);':'check.data());\n    agree();')).join('\n');
  const ranking=ranks.replace('std::min({a,b,c})/2','*std::min_element(shared.price.begin(),shared.price.end())');
  assert.notEqual(ranks,ranking);
  const key=between('    using shape','    static thread_local').trim();
  const ids=programs.filter(p=>!measured.includes('auto '+p+' ='));
  const args=[...plan.shape,...ids.map(p=>'reinterpret_cast<uintptr_t>('+p+')')].join(',');
  const code=`#include <array>
#include <atomic>
${declarations.slice(declarations.indexOf('using prism_row')).replace(/\/\/ Independent worker[^]*?struct rank_clock/,'struct rank_clock')}
namespace {
${key.replace('using shape','using prism_geometry').replace('>;',',uintptr_t'.repeat(ids.length)+'>;')}
using prism_times = std::array<double,${n}>;
struct prism_evidence {
    prism_times price{};
    std::atomic<bool> admitted{false};
};
struct prism_local {
    prism_evidence * shared=nullptr;
    prism_times mean{};
    std::array<uint64_t,${n}> visits{};
};
static std::map<prism_geometry,prism_evidence> prism_proofs;
enum prism_field { ${names.map(k=>'metric_'+k).join(', ')}, metric_count };
static std::atomic<uint64_t> prism_counts[metric_count]{};
}
extern "C" EMSCRIPTEN_KEEPALIVE double prism_quote_observation(size_t field) {
    GGML_ASSERT(field < metric_count);
    return double(prism_counts[field].load(std::memory_order_relaxed));
}
extern "C" void prism_quoted_tile${signature}${apply}
    static thread_local std::map<prism_geometry,prism_local> quotes;
    const prism_geometry key(${args});
    auto & local=quotes[key];
    bool claimant=false;
    if (!local.shared) {
        std::lock_guard<std::mutex> held(rank_lock);
        const auto binding=prism_proofs.try_emplace(key);
        local.shared=&binding.first->second;
        claimant=binding.second;
        prism_counts[metric_bindings].fetch_add(1,std::memory_order_relaxed);
    }
    auto & shared=*local.shared;
    if (!claimant && !shared.admitted.load(std::memory_order_acquire)) {
        // Only the original witness has authority during admission.
        // No activation or output ever passes through the shared cell.
        apply(${incumbent},out);
        prism_counts[metric_pending].fetch_add(1,std::memory_order_relaxed);
        return;
    }
    const double begin=emscripten_get_now();
    if (!claimant) {
        ${measured.slice(measured.indexOf('auto compact')).trim()}
        const std::array<prism_row *,${n}> programs={${programs.join(', ')}};
        // Acquisition cost determines the initial order only. Each
        // sustained observation retires one real tile, exactly once.
        size_t best=0;
        for (size_t i=1;i<programs.size();i++) {
            if (!local.visits[i]) {
                if (local.visits[best] || shared.price[i]<shared.price[best]) best=i;
            } else if (local.visits[best] && local.mean[i]<local.mean[best]) best=i;
        }
        apply(programs[best],out);
        const double time=emscripten_get_now()-begin;
        local.mean[best]+=(time-local.mean[best])/double(++local.visits[best]);
        prism_counts[metric_${programs[0]}+best].fetch_add(1,std::memory_order_relaxed);
        return;
    }
${measured}${prices}
${ranking}
    prism_counts[metric_admissionMicros].fetch_add(
        uint64_t((emscripten_get_now()-begin)*1000.0+0.5),std::memory_order_relaxed);
    prism_counts[metric_publishes].fetch_add(1,std::memory_order_relaxed);
    shared.admitted.store(true,std::memory_order_release);
}`;
  return {code,proof:{plan,names,source:identity(source),target:identity(code)}};
}
export function bind(text){
  const source=admitted();
  assert.equal(text.split(source).length,2,'Unrecognized browser tile program');
  const {code,proof}=lower(source);
  return {source:text.replace(source,()=>code),proof};
}
if(import.meta.main){
  const [input,output]=process.argv.slice(2);
  const {source,proof}=bind(readFileSync(input,'utf8'));
  writeFileSync(output,source,{flag:'wx'});
  console.log(JSON.stringify(proof,null,2));
}

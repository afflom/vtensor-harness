// Exercise the generated C++ binding with deliberately interleaved
// deliveries. Test functions implement the browser row ABI only.
#include <algorithm>
#include <atomic>
#include <cassert>
#include <chrono>
#include <cstdint>
#include <cstring>
#include <future>
#include <map>
#include <mutex>
#include <tuple>
#include <vector>
#include <stdexcept>
#define EMSCRIPTEN_KEEPALIVE
#define GGML_ASSERT(x) do { if (!(x)) throw std::logic_error("rejected"); } while(false)
enum ggml_type { GGML_TYPE_IQ3_S, GGML_TYPE_IQ3_XXS };
static thread_local double now=0;
static double emscripten_get_now(){return now;}
#include "prices.inc"

static std::promise<void> entered,release;
static std::atomic<bool> freeze{true};
static thread_local bool mismatch=false;
static thread_local double directTime=1;
static void row(const void* w, const void*const* x, size_t count, float* out, size_t pitch) {
    for(size_t j=0;j<count;j++) out[j*pitch]=*static_cast<const uint8_t*>(w)+*static_cast<const uint8_t*>(x[j]);
}
#define ABI size_t,size_t,const void* w,const void*const* x,size_t,size_t count,float* out,size_t pitch
static void original(ABI) {
    now+=directTime;
    row(w,x,count,out,pitch);
}
static void alternate(ABI) {
    now+=2;
    row(w,x,count,out,pitch);
    if(freeze.exchange(false)) { entered.set_value();release.get_future().wait(); }
    if(mismatch) out[0]+=1;
}
extern "C" void prism_compact_s(ABI) { now+=3; row(w,x,count,out,pitch); }
extern "C" void prism_compact_xxs(ABI) { now+=4; row(w,x,count,out,pitch); }
extern "C" size_t prism_rank_bytes() {return sizeof(uint8_t);}
extern "C" void prism_rank_row(size_t,size_t,const void* w,void* r,
    const void*const* x,size_t,size_t count,float* out,size_t pitch) {
    if(w) std::memcpy(r,w,1);
    now+=w?4:1;
    row(r,x,count,out,pitch);
}

static void tile(uint8_t x,ggml_type type=GGML_TYPE_IQ3_S,prism_row* op=alternate){
    const uint8_t data[]={11,43},y=x+1;
    const void* inputs[]={&x,&y};
    float result[]={-1,-1,-1,-1,-1,-1};
    prism_quoted_tile(type,original,op,1,1,1,reinterpret_cast<const char*>(data),2,inputs,1,2,result,3);
    assert(result[0]==11+x && result[1]==43+x && result[2]==-1);
    assert(result[3]==11+y && result[4]==43+y && result[5]==-1);
}
int main(){
    auto owner=std::async(std::launch::async,[]{tile(7);});
    entered.get_future().wait();
    tile(31);
    assert(prism_quote_observation(metric_pending)==1);
    assert(prism_quote_observation(metric_publishes)==0);
    double costs[3]{};
    prism_rank_price(GGML_TYPE_IQ3_S,1,2,2,costs);
    assert(costs[0]==0);
    release.set_value();
    owner.get();
    assert(prism_quote_observation(metric_bindings)==2);
    assert(prism_quote_observation(metric_publishes)==1);
    prism_rank_price(GGML_TYPE_IQ3_S,1,2,2,costs);
    assert(costs[0]==2 && costs[1]==8 && costs[2]==2);
    tile(12);tile(13);tile(14);tile(15);
    assert(prism_quote_observation(metric_direct)==2);
    directTime=20;
    tile(16);tile(17);
    assert(prism_quote_observation(metric_lookup)==2);
    tile(9,GGML_TYPE_IQ3_S,prism_compact_xxs);
    assert(prism_quote_observation(metric_publishes)==2);
    mismatch=true;
    try {tile(5,GGML_TYPE_IQ3_XXS);assert(false);}
    catch(const std::logic_error&) {}
    assert(prism_quote_observation(metric_publishes)==2);
    double bad[3]{};
    prism_rank_price(GGML_TYPE_IQ3_XXS,1,2,2,bad);
    assert(bad[0]==0);
}

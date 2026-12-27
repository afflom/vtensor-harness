// Run an identical binary32 vector through each compiled GGML backend.
// The activation input is the same deterministic test data on both hosts.
#include "ggml.h"
#include "ggml-backend.h"
#include "ggml-alloc.h"
#ifdef __EMSCRIPTEN__
#include "ggml-cpu.h"
#endif
#include <cassert>
#include <cstdlib>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <vector>

#ifdef __EMSCRIPTEN__
// No tensors in this test may read external weights.
extern "C" void vtensor_gather(const ggml_tensor *, void *, const void *, size_t,
                               int64_t, int64_t, int64_t, int) {
    std::abort();
}
#endif

static ggml_tensor * self_gate(ggml_context * ctx, ggml_tensor * x) {
    return ggml_swiglu_split(ctx, x, x);
}

int main(int argc, char ** argv) {
    assert(argc >= 2);
    const int width = std::atoi(argv[1]);
    assert(width > 0);
#ifdef __EMSCRIPTEN__
    auto backend = ggml_backend_cpu_init();
#else
    assert(argc == 3);
    auto reg = ggml_backend_load(argv[2]);
    assert(reg);
    auto backend = ggml_backend_dev_init(ggml_backend_reg_dev_get(reg, 0), nullptr);
#endif
    assert(backend);
    std::vector<float> values(width), out(width);
    // Uniform binary fractions, spanning the negative and positive gate range.
    for (int i = 0; i < width; ++i) values[i] = 16.0f * (float(i) / width - 0.5f);
    for (auto op : {ggml_silu, ggml_sigmoid, ggml_softplus, self_gate}) {
        auto ctx = ggml_init({ggml_graph_overhead() + 2*ggml_tensor_overhead(), nullptr, true});
        assert(ctx);
        auto x = ggml_new_tensor_1d(ctx, GGML_TYPE_F32, width);
        auto y = op(ctx, x);
        auto graph = ggml_new_graph(ctx);
        ggml_build_forward_expand(graph, y);
        auto buffer = ggml_backend_alloc_ctx_tensors(ctx, backend);
        assert(buffer);
        ggml_backend_tensor_set(x, values.data(), 0, ggml_nbytes(x));
        assert(ggml_backend_graph_compute(backend, graph) == GGML_STATUS_SUCCESS);
        ggml_backend_tensor_get(y, out.data(), 0, ggml_nbytes(y));
        for (size_t i = 0; i < out.size(); ++i) {
            uint32_t word, input;
            assert(std::isfinite(out[i]));
            memcpy(&word, &out[i], sizeof word);
            memcpy(&input, &values[i], sizeof input);
            printf("%s %08x %08x\n", ggml_op_desc(y), input, word);
        }
        ggml_backend_buffer_free(buffer);
        ggml_free(ctx);
    }
    // Use independent gates, broadcast over rows and tokens, and slide over
    // multiple positions in each sequence. Sizes below are fixture inputs.
    for (auto name : {"GATE", "BROADCAST", "CONV"}) {
        const bool conv = !strcmp(name, "CONV");
        auto ctx = ggml_init({ggml_graph_overhead() + 3*ggml_tensor_overhead(), nullptr, true});
        assert(ctx);
        const int taps = 4, tokens = 3, sequences = 2;
        auto x = conv ? ggml_new_tensor_3d(ctx, GGML_TYPE_F32, taps-1+tokens, width, sequences)
                      : ggml_new_tensor_3d(ctx, GGML_TYPE_F32, width, tokens, sequences);
        auto w = conv ? ggml_new_tensor_2d(ctx, GGML_TYPE_F32, taps, width)
                      : !strcmp(name, "GATE") ? ggml_dup_tensor(ctx, x)
                      : ggml_new_tensor_2d(ctx, GGML_TYPE_F32, 1, tokens);
        auto y = conv ? ggml_ssm_conv(ctx,x,w)
                      : !strcmp(name, "GATE") ? ggml_swiglu_split(ctx,x,w) : ggml_mul(ctx,x,w);
        auto graph = ggml_new_graph(ctx);
        ggml_build_forward_expand(graph,y);
        auto buffer = ggml_backend_alloc_ctx_tensors(ctx,backend);
        assert(buffer);
        for (auto t : {x,w}) {
            std::vector<float> data(ggml_nelements(t));
            for (size_t j = 0; j < data.size(); j++)
                data[j] = t == x ? float(int((j*17)%4093)-2046)/256.0f : float(int((j*41)%2039)-1019)/512.0f;
            ggml_backend_tensor_set(t,data.data(),0,ggml_nbytes(t));
        }
        assert(ggml_backend_graph_compute(backend,graph) == GGML_STATUS_SUCCESS);
        std::vector<float> result(ggml_nelements(y));
        ggml_backend_tensor_get(y,result.data(),0,ggml_nbytes(y));
        for (size_t j=0; j<result.size(); ++j) {
            uint32_t word;
            assert(std::isfinite(result[j]));
            memcpy(&word,&result[j],sizeof word);
            printf("%s %08x %08x\n",name,unsigned(j),word);
        }
        ggml_backend_buffer_free(buffer);
        ggml_free(ctx);
    }
    // Logical row maps across broadcast, concatenation and HC output mixing.
    for (auto name : {"ADD", "REPEAT", "CONCAT", "SCALE", "POST", "MIX"}) {
        auto ctx = ggml_init({ggml_graph_overhead() + 6*ggml_tensor_overhead(), nullptr, true});
        assert(ctx);
        const int streams=3, positions=2;
        auto x = ggml_new_tensor_2d(ctx, GGML_TYPE_F32, width, positions);
        auto r = ggml_new_tensor_3d(ctx, GGML_TYPE_F32, width, streams, positions);
        auto g = ggml_new_tensor_2d(ctx, GGML_TYPE_F32, streams, positions);
        auto c = ggml_new_tensor_3d(ctx, GGML_TYPE_F32, streams, streams, positions);
        auto b = ggml_new_tensor_1d(ctx, GGML_TYPE_F32, width);
        auto y = !strcmp(name,"ADD") ? ggml_add(ctx,r,b) :
                 !strcmp(name,"REPEAT") ? ggml_repeat(ctx,b,r) :
                 !strcmp(name,"CONCAT") ? ggml_concat(ctx,x,b,1) :
                 !strcmp(name,"SCALE") ? ggml_scale_bias(ctx,x,0.375f,0.125f) :
                 ggml_dsv4_hc_post(ctx,x,r,g,!strcmp(name,"MIX") ? c : nullptr);
        auto graph=ggml_new_graph(ctx);
        ggml_build_forward_expand(graph,y);
        auto buffer=ggml_backend_alloc_ctx_tensors(ctx,backend);
        assert(buffer);
        int salt=0;
        for(auto t : {x,r,g,c,b}) {
            std::vector<float> data(ggml_nelements(t));
            ++salt;
            for(size_t j=0; j<data.size(); j++) data[j]=float(int((j*salt+7)%131)-65)/17.0f;
            ggml_backend_tensor_set(t,data.data(),0,ggml_nbytes(t));
        }
        assert(ggml_backend_graph_compute(backend,graph)==GGML_STATUS_SUCCESS);
        std::vector<float> result(ggml_nelements(y));
        ggml_backend_tensor_get(y,result.data(),0,ggml_nbytes(y));
        for(size_t j=0; j<result.size(); j++){
            uint32_t word;
            assert(std::isfinite(result[j]));
            memcpy(&word,&result[j],sizeof word);
            printf("%s %08x %08x\n",name,unsigned(j),word);
        }
        ggml_backend_buffer_free(buffer);
        ggml_free(ctx);
    }
    // Binary32 query, half-storage K/V and a causal mask. Exercise more
    // than one nonzero position and both shared and per-head queries.
    {
        constexpr int d=64, heads=2, positions=9, cells=64;
        auto ctx = ggml_init({ggml_graph_overhead()+5*ggml_tensor_overhead(),nullptr,true});
        assert(ctx);
        auto q=ggml_new_tensor_3d(ctx,GGML_TYPE_F32,d,positions,heads);
        auto k=ggml_new_tensor_2d(ctx,GGML_TYPE_F16,d,cells);
        auto v=ggml_dup_tensor(ctx,k);
        auto mask=ggml_new_tensor_2d(ctx,GGML_TYPE_F16,cells,positions);
        auto y=ggml_flash_attn_ext(ctx,q,k,v,mask,1/std::sqrt(float(d)),0,0);
        auto graph=ggml_new_graph(ctx);
        ggml_build_forward_expand(graph,y);
        auto buffer=ggml_backend_alloc_ctx_tensors(ctx,backend);
        assert(buffer);
        std::vector<float> queries(ggml_nelements(q));
        for (size_t i=0;i<queries.size();++i) queries[i]=float(int((i*width)%353)-176)/51;
        ggml_backend_tensor_set(q,queries.data(),0,ggml_nbytes(q));
        for (auto t:{k,v,mask}) {
            std::vector<ggml_fp16_t> data(ggml_nelements(t));
            for(size_t i=0;i<data.size();++i) {
                float a=t==mask ? (i%cells<=i/cells ? 0.0f : -INFINITY)
                    : float(int((i*(t==k?73:43))%101)-50)/23;
                data[i]=ggml_fp32_to_fp16(a);
            }
            ggml_backend_tensor_set(t,data.data(),0,ggml_nbytes(t));
        }
        assert(ggml_backend_graph_compute(backend,graph)==GGML_STATUS_SUCCESS);
        std::vector<float> result(ggml_nelements(y));
        ggml_backend_tensor_get(y,result.data(),0,ggml_nbytes(y));
        for(size_t j=0;j<result.size();++j) {
            uint32_t word;
            assert(std::isfinite(result[j]));
            memcpy(&word,&result[j],sizeof word);
            printf("ATTENTION %08x %08x\n",unsigned(j),word);
        }
        ggml_backend_buffer_free(buffer);
        ggml_free(ctx);
    }
    ggml_backend_free(backend);
}

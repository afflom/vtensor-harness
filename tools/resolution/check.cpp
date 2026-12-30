// Compare the entire output of real vTensor graph executions. Inputs are
// synthetic, deterministic and identical across library and team changes.
#include "ggml.h"
#include "ggml-backend.h"
#include "ggml-alloc.h"
#include <cassert>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <random>
#ifdef NDEBUG
#error Assertions required
#endif
int main(int argc, char **argv) {
    assert(argc == 10);
    auto reg = ggml_backend_load(argv[1]);
    assert(reg);
    auto backend = ggml_backend_dev_init(ggml_backend_reg_dev_get(reg, 0), nullptr);
    assert(backend);
    auto set = reinterpret_cast<void(*)(ggml_backend_t,int)>(
        ggml_backend_reg_get_proc_address(reg,"ggml_backend_set_n_threads"));
    assert(set);
    set(backend, std::atoi(argv[2]));
    auto n = std::atoi(argv[3]), h = std::atoi(argv[4]), cols = std::atoi(argv[5]);
    auto tokens = std::atoi(argv[6]), streams = std::atoi(argv[7]), calls = std::atoi(argv[8]);
    assert(n>0 && h>0 && cols>0 && tokens>0 && streams>0 && calls>0);
    auto ctx = ggml_init({ggml_graph_overhead()+5*ggml_tensor_overhead(), nullptr, true});
    assert(ctx);
    auto q = ggml_new_tensor_4d(ctx,GGML_TYPE_F32,n,h,tokens,streams);
    auto k = ggml_new_tensor_4d(ctx,GGML_TYPE_F32,n,1,cols,streams);
    auto w = ggml_new_tensor_4d(ctx,GGML_TYPE_F32,h,tokens,1,streams);
    auto m = ggml_new_tensor_2d(ctx,GGML_TYPE_F16,cols,tokens);
    auto out = ggml_lightning_indexer(ctx,q,k,w,m);
    auto graph = ggml_new_graph(ctx);
    ggml_build_forward_expand(graph,out);
    auto buf = ggml_backend_alloc_ctx_tensors(ctx,backend);
    assert(buf);
    std::mt19937 rng;
    for(auto t : {q,k,w}) {
        std::vector<float> data(ggml_nelements(t));
        for(auto &v:data) v = std::ldexp(float(int(rng()>>8)-(1<<23)), -int(20+rng()%17));
        ggml_backend_tensor_set(t,data.data(),0,ggml_nbytes(t));
    }
    std::vector<ggml_fp16_t> mask(ggml_nelements(m));
    for(int i=0;i<ggml_nelements(m);++i)
        mask[i] = ggml_fp32_to_fp16((i/cols==1 || i%7==0) ? -INFINITY : float(i%5)/8);
    ggml_backend_tensor_set(m,mask.data(),0,ggml_nbytes(m));
    std::vector<float> scores(ggml_nelements(out));
    auto file = std::fopen(argv[9],"wb");
    assert(file);
    for(int i=0;i<calls;++i) {
        auto start=std::chrono::steady_clock::now();
        assert(ggml_backend_graph_compute(backend,graph)==GGML_STATUS_SUCCESS);
        printf("%lld\n",(long long)std::chrono::duration_cast<std::chrono::nanoseconds>(
            std::chrono::steady_clock::now()-start).count());
        ggml_backend_tensor_get(out,scores.data(),0,ggml_nbytes(out));
        for(size_t j=0;j<scores.size();++j)
            assert(std::isfinite(scores[j]) == std::isfinite(ggml_fp16_to_fp32(mask[j%mask.size()])));
        assert(fwrite(scores.data(),sizeof(float),scores.size(),file)==scores.size());
    }
    assert(!fclose(file));
    ggml_backend_buffer_free(buf);
    ggml_free(ctx);
    ggml_backend_free(backend);
}

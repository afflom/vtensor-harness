// Run the actual production graph shapes. Use the same score bytes for
// the previous full-sort view and for the new ordered prefix operator.
#include "ggml.h"
#include "ggml-backend.h"
#include "ggml-alloc.h"
#include <algorithm>
#include <cassert>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <numeric>
#include <random>
#include <vector>
#ifdef NDEBUG
#error Assertions required
#endif
int main(int argc,char **argv) {
    assert(argc==8);
    auto reg=ggml_backend_load(argv[1]);
    assert(reg);
    auto backend=ggml_backend_dev_init(ggml_backend_reg_dev_get(reg,0),nullptr);
    assert(backend);
    auto set=reinterpret_cast<ggml_backend_set_n_threads_t>(
        ggml_backend_reg_get_proc_address(reg,"ggml_backend_set_n_threads"));
    assert(set);
    set(backend,std::atoi(argv[2]));
    const int width=std::atoi(argv[3]), count=std::atoi(argv[4]), rows=std::atoi(argv[5]);
    const bool view=std::atoi(argv[6])!=0;
    const int repeats=std::atoi(argv[7]);
    assert(width>=count && count>0 && rows>0 && repeats>0);
    auto ctx=ggml_init({ggml_graph_overhead()+3*ggml_tensor_overhead(),nullptr,true});
    assert(ctx);
    auto graph=ggml_new_graph(ctx);
    auto x=ggml_new_tensor_2d(ctx,GGML_TYPE_F32,width,rows);
    auto y=view ? ggml_argsort_top_k(ctx,x,count) : ggml_top_k(ctx,x,count);
    ggml_build_forward_expand(graph,y);
    auto buf=ggml_backend_alloc_ctx_tensors(ctx,backend);
    assert(buf);
    auto storage=view ? y->src[0] : y;
    assert(storage->ne[0]==(view ? width : count));
    std::vector<float> scores(ggml_nelements(x));
    std::vector<int32_t> ids(ggml_nelements(storage)),order(width);
    std::mt19937 random;
    const float special[]={-0.f,0.f,INFINITY,-INFINITY,NAN,1.f,-1.f};
    for(int trial=0;trial<repeats;++trial) {
        for(size_t i=0;i<scores.size();++i) {
            auto bits=random();
            scores[i]=trial==0 ? special[i%std::size(special)] :
                trial==1 ? -INFINITY : float(int(bits%65536)-32768)/32768;
        }
        ggml_backend_tensor_set(x,scores.data(),0,ggml_nbytes(x));
        auto start=std::chrono::steady_clock::now();
        assert(ggml_backend_graph_compute(backend,graph)==GGML_STATUS_SUCCESS);
        auto ns=std::chrono::duration_cast<std::chrono::nanoseconds>(
            std::chrono::steady_clock::now()-start).count();
        assert(fwrite(&ns,sizeof(ns),1,stdout)==1);
        ggml_backend_tensor_get(storage,ids.data(),0,ggml_nbytes(storage));
        for(int j=0;j<rows;++j) {
            const auto source=scores.data()+j*width;
            std::iota(order.begin(),order.end(),0);
            std::stable_sort(order.begin(),order.end(),[=](int a,int b){
                return !std::isnan(source[a]) && (std::isnan(source[b]) || source[a]>source[b]);
            });
            auto result=ids.data()+j*storage->ne[0];
            assert(std::equal(order.begin(),order.begin()+count,result));
            assert(fwrite(result,sizeof(int32_t),count,stdout)==size_t(count));
        }
    }
    ggml_backend_buffer_free(buf);
    ggml_free(ctx);
    ggml_backend_free(backend);
}

// Independent GGML caller. Emit every output word for comparison across
// releases, including padded inputs and distinct head/batch coordinates.
#include "ggml.h"
#include "ggml-backend.h"
#include "ggml-alloc.h"
#include <cassert>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
#ifdef NDEBUG
#error Assertions required
#endif
int main(int argc,char **argv) {
    assert(argc==3);
    auto reg=ggml_backend_load(argv[1]);
    assert(reg);
    auto backend=ggml_backend_dev_init(ggml_backend_reg_dev_get(reg,0),nullptr);
    assert(backend);
    auto set=reinterpret_cast<ggml_backend_set_n_threads_t>(
        ggml_backend_reg_get_proc_address(reg,"ggml_backend_set_n_threads"));
    assert(set);
    set(backend,std::atoi(argv[2]));
    auto ctx=ggml_init({ggml_graph_overhead()+20*ggml_tensor_overhead(),nullptr,true});
    assert(ctx);
    auto graph=ggml_new_graph(ctx);
    auto table=ggml_new_tensor_3d(ctx,GGML_TYPE_F32,38,3,5);
    auto x=ggml_view_3d(ctx,table,33,3,5,table->nb[1],table->nb[2],sizeof(float));
    auto gate=ggml_new_tensor_3d(ctx,GGML_TYPE_F32,33,3,5);
    auto weight=ggml_new_tensor_2d(ctx,GGML_TYPE_F32,3,5);
    auto q=ggml_new_tensor_4d(ctx,GGML_TYPE_F32,64,3,4,2);
    auto k=ggml_new_tensor_4d(ctx,GGML_TYPE_F16,64,39,2,2);
    auto v=ggml_new_tensor_4d(ctx,GGML_TYPE_F16,64,39,2,2);
    auto mask=ggml_new_tensor_2d(ctx,GGML_TYPE_F16,39,3);
    auto outputs={ggml_rms_norm(ctx,x,1e-5f),ggml_dsv4_hc_pre(ctx,x,weight),
        ggml_dsv4_hc_pre_gated(ctx,x,gate,0.5f),ggml_flash_attn_ext(ctx,q,k,v,mask,0.125f,0,0)};
    for(auto out:outputs) ggml_build_forward_expand(graph,out);
    auto buf=ggml_backend_alloc_ctx_tensors(ctx,backend);
    assert(buf);
    int phase=0;
    for(auto t:{table,gate,weight,q,k,v,mask}) {
        ++phase;
        std::vector<float> data(ggml_nelements(t));
        for(int i=0;i<ggml_nelements(t);++i)
            data[i]=t==mask ? (i%5==0 ? -INFINITY : (i%3)*0.25f) : ((i*phase)%97-48)*0.03125f;
        if(t->type==GGML_TYPE_F32) ggml_backend_tensor_set(t,data.data(),0,ggml_nbytes(t));
        else {
            std::vector<ggml_fp16_t> words(data.size());
            ggml_fp32_to_fp16_row(data.data(),words.data(),words.size());
            ggml_backend_tensor_set(t,words.data(),0,ggml_nbytes(t));
        }
    }
    assert(ggml_backend_graph_compute(backend,graph)==GGML_STATUS_SUCCESS);
    for(auto out:outputs){
        std::vector<float> data(ggml_nelements(out));
        ggml_backend_tensor_get(out,data.data(),0,ggml_nbytes(out));
        for(float f:data)assert(std::isfinite(f));
        assert(fwrite(data.data(),sizeof(float),data.size(),stdout)==data.size());
    }
    ggml_backend_buffer_free(buf);
    ggml_free(ctx);
    ggml_backend_free(backend);
}

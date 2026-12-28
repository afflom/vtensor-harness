// Independent dispatch through the actual native vTensor GGML plugin.
// Only the original coefficients, dimensions and causal inputs are shared
// with the decoder graph. The provider owns this graph's working buffers.
#include "ggml-backend.h"
#include "ggml-alloc.h"

struct NativeDevice {
    ggml_backend_t device;
    NativeDevice() {
        auto library=getenv("PRISM_ACTIVATION_LIBRARY");
        assert(library);
        auto registry=ggml_backend_load(library);
        assert(registry);
        device=ggml_backend_dev_init(ggml_backend_reg_dev_get(registry,0),nullptr);
        assert(device);
    }
    ~NativeDevice(){ggml_backend_free(device);}
};
struct Activation {
    ggml_context *ctx;
    vector<pair<ggml_tensor*,const V*>> operands;
    Activation(size_t sources){
        ctx=ggml_init({ggml_graph_overhead()+(sources+1)*ggml_tensor_overhead(),nullptr,true});
        assert(ctx);
    }
    ~Activation(){ggml_free(ctx);}
    ggml_tensor *row(const V&x,size_t width,size_t second=1){
        assert(width&&second&&x.size()%(width*second)==0);
        auto *t=ggml_new_tensor_3d(ctx,GGML_TYPE_F32,width,second,x.size()/(width*second));
        operands.emplace_back(t,&x);
        return t;
    }
    V run(ggml_tensor *target){
        static NativeDevice host;
        auto *g=ggml_new_graph(ctx);
        ggml_build_forward_expand(g,target);
        auto buffer=ggml_backend_alloc_ctx_tensors(ctx,host.device);
        assert(buffer);
        for(auto [t,x]:operands)ggml_backend_tensor_set(t,x->data(),0,ggml_nbytes(t));
        assert(ggml_backend_graph_compute(host.device,g)==GGML_STATUS_SUCCESS);
        V result(ggml_nelements(target));
        ggml_backend_tensor_get(target,result.data(),0,ggml_nbytes(target));
        ggml_backend_buffer_free(buffer);
        return result;
    }
};
V sig(const V&x){
    Activation a(1);
    return a.run(ggml_sigmoid(a.ctx,a.row(x,x.size())));
}
V native_norm(const V&x,size_t width,float eps){
    Activation a(1);
    return a.run(ggml_rms_norm(a.ctx,a.row(x,width,x.size()/width),eps));
}
V native_delta(const V&q,const V&k,const V&v,const V&g,const V&b,V&state,size_t d){
    Activation a(6);
    auto y=a.run(ggml_gated_delta_net(a.ctx,a.row(q,d,q.size()/d),a.row(k,d,k.size()/d),
        a.row(v,d,v.size()/d),a.row(g,1,g.size()),a.row(b,1,b.size()),a.row(state,d,d),1));
    assert(y.size()==v.size()+state.size());
    copy(y.begin()+v.size(),y.end(),state.begin());
    y.resize(v.size());
    return y;
}
V native_mix(const V&x,const V&gate,size_t width){
    Activation a(2);
    size_t streams=x.size()/width;
    return a.run(ggml_dsv4_hc_pre_gated(a.ctx,a.row(x,width,streams),a.row(gate,width,streams),1.f/streams));
}

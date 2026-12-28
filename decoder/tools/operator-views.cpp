// Synchronous primitive boundary for a native conformance session. All
// operand and result spans are borrowed from the graph for one invocation.
#include <node_api.h>
#include <ggml-cpu.h>
#include <ggml-backend.h>
#include <dlfcn.h>
#include <cstdlib>
#include <cstdint>
#include <cmath>
#include <memory>
#include <ggml-alloc.h>

namespace {
void require(bool ok){if(!ok)throw "Invalid physical operation";}
void checked(napi_status status){require(status==napi_ok);}
struct View {
    size_t length;
    float *base;
    View(napi_env env,napi_value arg){
        napi_typedarray_type type;
        void *ptr;
        checked(napi_get_typedarray_info(env,arg,&type,&length,&ptr,nullptr,nullptr));
        require(type==napi_float32_array&&length&&length<=INT32_MAX&&ptr&&
                uintptr_t(ptr)%alignof(float)==0);
        base=static_cast<float*>(ptr);
    }
    bool separate(View v) const {
        return uintptr_t(base+length)<=uintptr_t(v.base)||uintptr_t(v.base+v.length)<=uintptr_t(base);
    }
};
struct Devices {
    ggml_backend_t cpu=nullptr,vector=nullptr;
    ~Devices(){if(cpu)ggml_backend_free(cpu);if(vector)ggml_backend_free(vector);}
};
enum class Op { Softplus, Probability, Swish, SwiGLU };
template<Op kind>
napi_value run(napi_env env,napi_callback_info info){
    try{
        constexpr bool glu=kind==Op::SwiGLU;
        constexpr size_t argc=glu?4:3;
        napi_value argv[argc],result;
        size_t n=argc;
        void *data;
        checked(napi_get_cb_info(env,info,&n,argv,nullptr,&data));
        require(n==argc&&data);
        auto &devices=*static_cast<Devices*>(data);
        auto device=devices.vector;
        double width;
        checked(napi_get_value_double(env,argv[0],&width));
        View x(env,argv[1]),y(env,argv[2]);
        require(width>0&&width<=x.length&&std::floor(width)==width&&x.length%size_t(width)==0);
        require(y.length==x.length&&x.separate(y));
        constexpr size_t tensors=glu?3:2;
        std::unique_ptr<ggml_context,decltype(&ggml_free)> guard(
          ggml_init({ggml_graph_overhead_custom(tensors,false)+tensors*ggml_tensor_overhead(),nullptr,true}),ggml_free);
        auto *ctx=guard.get();
        require(ctx);
        auto row=[&](View v){
            auto *r=ggml_new_tensor_2d(ctx,GGML_TYPE_F32,size_t(width),v.length/size_t(width));
            (void)v;
            return r;
        };
        auto *a=row(x);
        ggml_tensor *dst=nullptr;
        if constexpr(kind==Op::Softplus)dst=ggml_softplus(ctx,a);
        if constexpr(kind==Op::Probability)dst=ggml_soft_max(ctx,a);
        if constexpr(kind==Op::Swish)dst=ggml_silu(ctx,a);
        if constexpr(glu){
            View b(env,argv[3]);
            require(b.length==x.length&&b.separate(y));
            dst=ggml_swiglu_split(ctx,a,row(b));
        }
        require(dst&&ggml_backend_supports_op(device,dst)&&size_t(ggml_nelements(dst))==y.length);
        std::unique_ptr<ggml_backend_buffer,decltype(&ggml_backend_buffer_free)> storage(
            ggml_backend_alloc_ctx_tensors(ctx,device),ggml_backend_buffer_free);
        require(storage.get());
        ggml_backend_tensor_set(a,x.base,0,x.length*sizeof(float));
        if constexpr(glu){
            View b(env,argv[3]);
            ggml_backend_tensor_set(dst->src[1],b.base,0,b.length*sizeof(float));
        }
        auto *graph=ggml_new_graph_custom(ctx,tensors,false);
        ggml_build_forward_expand(graph,dst);
        require(ggml_backend_graph_compute(device,graph)==GGML_STATUS_SUCCESS);
        ggml_backend_tensor_get(dst,y.base,0,y.length*sizeof(float));
        checked(napi_get_undefined(env,&result));
        return result;
    }catch(const char *s){
        napi_throw_error(env,nullptr,s);return nullptr;
    }
}
}
NAPI_MODULE_INIT(){
    try{
        auto devices=std::make_unique<Devices>();
        const char *name=std::getenv("PRISM_ACTIVATION_LIBRARY");
        require(name);
        auto registry=ggml_backend_load(name);
        require(registry&&ggml_backend_reg_dev_count(registry));
        devices->vector=ggml_backend_dev_init(ggml_backend_reg_dev_get(registry,0),nullptr);
        devices->cpu=ggml_backend_cpu_init();
        require(devices->cpu&&devices->vector);
        auto bind=[&](const char *name,napi_callback fn){
            napi_value method;
            checked(napi_create_function(env,name,NAPI_AUTO_LENGTH,fn,devices.get(),&method));
            checked(napi_set_named_property(env,exports,name,method));
        };
        bind("silu",run<Op::Swish>);bind("swiglu",run<Op::SwiGLU>);
        bind("softplus",run<Op::Softplus>);bind("softmax",run<Op::Probability>);
        auto library=[&](const char *name,auto symbol){
            Dl_info object{};
            napi_value value;
            require(dladdr(reinterpret_cast<void *>(symbol),&object)&&object.dli_fname);
            checked(napi_create_string_utf8(env,object.dli_fname,NAPI_AUTO_LENGTH,&value));
            checked(napi_set_named_property(env,exports,name,value));
        };
        library("cpu",ggml_backend_cpu_init);
        library("base",ggml_get_type_traits);
        checked(napi_add_env_cleanup_hook(env,[](void *p){delete static_cast<Devices*>(p);},devices.get()));
        devices.release();
        return exports;
    }catch(const char *s){napi_throw_error(env,nullptr,s);return nullptr;}
}

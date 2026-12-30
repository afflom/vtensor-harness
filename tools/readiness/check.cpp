// Drop the measuring context before binding. No tensor or input values
// from it may be needed by a fresh scheduler.
#include "ggml.h"
#include "ggml-backend.h"
#include "ggml-cpp.h"
#include <cassert>
#include <cstdio>
#include <cstdlib>
#include <vector>
#ifdef NDEBUG
#error Assertions required
#endif
struct graph {
    ggml_context_ptr ctx{ggml_init({ggml_graph_overhead()+2*ggml_tensor_overhead(),nullptr,true})};
    ggml_cgraph * gf=ggml_new_graph(ctx.get());
    ggml_tensor * x;
    ggml_tensor * y;
    explicit graph(int n) {
        x=ggml_new_tensor_1d(ctx.get(),GGML_TYPE_F32,n);
        ggml_set_input(x);
        y=ggml_add(ctx.get(),x,x);
        ggml_set_output(y);
        ggml_build_forward_expand(gf,y);
    }
};
int main(int argc,char **argv) {
    assert(argc>2);
    auto registry=ggml_backend_load(argv[1]);
    assert(registry);
    ggml_backend_ptr backend(ggml_backend_dev_init(ggml_backend_reg_dev_get(registry,0),nullptr));
    assert(backend);
    auto raw=backend.get();
    auto scheduler=[&](){
        return ggml_backend_sched_ptr(ggml_backend_sched_new(&raw,nullptr,1,GGML_DEFAULT_GRAPH_SIZE,false,false));
    };
    for(int i=2;i<argc;++i) {
        int width=std::atoi(argv[i]);
        assert(width>0);
        ggml_gallocr_ptr plan;
        size_t measured=0,descriptors=0;
        {
            graph g(width);
            auto s=scheduler();
            ggml_backend_sched_reserve_size(s.get(),g.gf,&measured);
            plan.reset(ggml_backend_sched_take_plan(s.get(),&descriptors));
            assert(measured && descriptors);
        }
        for(bool retain : {true,true,false}) {
            graph g(width);
            auto s=scheduler();
            assert(ggml_backend_sched_bind_plan(s.get(),plan.get(),retain));
            assert(!ggml_backend_sched_bind_plan(s.get(),plan.get(),true));
            assert(ggml_backend_sched_get_buffer_size(s.get(),raw)==measured);
            assert(ggml_backend_sched_alloc_graph(s.get(),g.gf));
            std::vector<float> x(width),y(width);
            for(int j=0;j<width;++j)x[j]=float(j-i);
            ggml_backend_tensor_set(g.x,x.data(),0,ggml_nbytes(g.x));
            assert(ggml_backend_sched_graph_compute(s.get(),g.gf)==GGML_STATUS_SUCCESS);
            ggml_backend_tensor_get(g.y,y.data(),0,ggml_nbytes(g.y));
            for(int j=0;j<width;++j)assert(y[j]==x[j]+x[j]);
        }
        std::printf("%d %zu %zu\n",width,measured,descriptors);
    }
}

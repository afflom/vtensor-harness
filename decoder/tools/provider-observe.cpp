// Replay an admitted prefix with and without public GGML observation.
// Read only computed floating point tensors requested by the comparison.
#include <llama.h>
#include <ggml-backend.h>
#include <cassert>
#include <bit>
#include <algorithm>
#include <fstream>
#include <string>
#include <vector>
#include <cmath>
#include <iostream>
#include <iomanip>

struct Trace {
    std::string until;
    std::ofstream map{"operations.txt"};
    size_t index=0;
    bool done=false;
    static bool observe(ggml_tensor *node,bool ask,void *data){
        auto &t=*static_cast<Trace*>(data);
        const std::string name=node->name;
        if(ask)return !t.done&&node->type==GGML_TYPE_F32&&ggml_is_contiguous(node)&&
            node->op!=GGML_OP_NONE;
        const size_t n=ggml_nelements(node);
        std::vector<float> values(n);
        ggml_backend_tensor_get(node,values.data(),0,n*sizeof(float));
        const auto id=std::to_string(t.index++);
        std::ofstream file("row."+id,std::ios::binary);
        file.write(reinterpret_cast<const char*>(values.data()),n*sizeof(float));
        assert(file);
        t.map<<id<<" "<<ggml_op_desc(node)<<" "<<std::quoted(name)<<" "<<n;
        for(const auto *src:node->src)if(src)t.map<<" "<<std::quoted(src->name);
        t.map<<std::endl;
        if(name==t.until)t.done=true;
        return true;
    }
};
int main(int argc,char**argv){
    assert(argc>5);
    const auto plugin=ggml_backend_load(argv[1]);
    assert(plugin&&ggml_backend_reg_dev_count(plugin)>0);
    llama_backend_init();
    auto mp=llama_model_default_params();
    mp.n_gpu_layers=0;
    auto model=llama_model_load_from_file(argv[2],mp);
    assert(model);
    const auto vocab=llama_vocab_n_tokens(llama_model_get_vocab(model));
    auto cp=llama_context_default_params();
    cp.n_ctx=0;
    cp.n_threads=cp.n_threads_batch=std::stoi(argv[3]);
    Trace trace{argv[4]};
    std::vector<llama_token> ids;
    for(int i=5;i<argc;i++)ids.push_back(std::stoi(argv[i]));
    std::vector<float> reference;
    for(bool inspect:{false,true}){
        if(inspect){cp.cb_eval=Trace::observe;cp.cb_eval_user_data=&trace;}
        auto *ctx=llama_init_from_model(model,cp);
        assert(ctx);
        auto *batch=llama_batch_ext_init(ctx);
        assert(batch);
        int last=-1;
        for(auto id:ids){
            last=llama_batch_ext_add_token(batch,0,id);
            assert(last>=0);
        }
        assert(llama_batch_ext_set_output_logits(batch,last,true));
        assert(llama_process(ctx,LLAMA_PROCESS_TYPE_DECODE,batch)==0);
        llama_batch_ext_free(batch);
        auto *scores=llama_get_logits_ith(ctx,-1);
        assert(scores);
        const auto best=std::max_element(scores,scores+vocab);
        double denom=0;
        for(auto i=scores;i<scores+vocab;i++)denom+=std::exp(double(*i)-*best);
        std::cout<<(inspect?"observed":"control")<<" "<<best-scores<<" "
                 <<std::setprecision(17)<<-std::log(denom)<<std::endl;
        if(!inspect)reference.assign(scores,scores+vocab);
        else {
            assert(trace.done);
            assert(std::equal(reference.begin(),reference.end(),scores,[](float a,float b){
                return std::bit_cast<uint32_t>(a)==std::bit_cast<uint32_t>(b);
            }));
        }
        llama_free(ctx);
    }
    llama_model_free(model);
    llama_backend_free();
}

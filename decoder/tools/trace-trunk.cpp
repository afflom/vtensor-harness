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
    std::ofstream data{"values.bin",std::ios::binary};
    std::ofstream map{"operations.txt"};
    size_t position=0;
    static bool observe(ggml_tensor *node,bool ask,void *data){
        auto &t=*static_cast<Trace*>(data);
        const std::string name=node->name;
        if(ask)return node->type==GGML_TYPE_F32&&ggml_is_contiguous(node)&&
            (name.starts_with("l_last-") || name.starts_with("new_state-") ||
             name.starts_with("attn_pregate-") || name.starts_with("hc_combine-") ||
             (node->op==GGML_OP_ROPE && (name.starts_with("Qcur-") ||
                name.starts_with("Kcur-") || name.starts_with("indexer_q-"))) ||
             (node->op==GGML_OP_MUL_MAT && name.starts_with("Vcur-")));
        const size_t n=ggml_nelements(node);
        std::vector<float> values(n);
        ggml_backend_tensor_get(node,values.data(),0,n*sizeof(float));
        const auto offset=t.data.tellp();
        t.data.write(reinterpret_cast<const char*>(values.data()),n*sizeof(float));
        assert(t.data);
        t.map<<t.position<<" "<<offset<<" "<<ggml_op_desc(node)<<" "<<std::quoted(name)<<" "<<n;
        for(const auto *src:node->src)if(src)t.map<<" "<<std::quoted(src->name);
        t.map<<std::endl;
        return true;
    }
};
int main(int argc,char**argv){
    assert(argc>4);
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
    Trace trace;
    std::vector<llama_token> ids;
    for(int i=4;i<argc;i++)ids.push_back(std::stoi(argv[i]));
    std::vector<std::vector<float>> reference;
    for(bool inspect:{false,true}){
        if(inspect){cp.cb_eval=Trace::observe;cp.cb_eval_user_data=&trace;}
        auto *ctx=llama_init_from_model(model,cp);
        assert(ctx);
        for(trace.position=0;trace.position<ids.size();trace.position++){
            auto *batch=llama_batch_ext_init(ctx);
            assert(batch);
            const auto last=llama_batch_ext_add_token(batch,0,ids[trace.position]);
            assert(last>=0);
            const llama_pos position=trace.position;
            assert(llama_batch_ext_set_pos(batch,last,&position));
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
            if(!inspect)reference.emplace_back(scores,scores+vocab);
            else {
                auto &row=reference.at(trace.position);
                std::ofstream logits("logits."+std::to_string(trace.position),std::ios::binary);
                logits.write(reinterpret_cast<const char*>(row.data()),vocab*sizeof(float));
                assert(logits);
                assert(std::equal(row.begin(),row.end(),scores,[](float a,float b){
                    return std::bit_cast<uint32_t>(a)==std::bit_cast<uint32_t>(b);
                }));
            }
        }
        llama_free(ctx);
    }
    llama_model_free(model);
    llama_backend_free();
}

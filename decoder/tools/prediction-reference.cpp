// The reference carries its own target and draft state. Only the supplied
// prompt, the observation count and the model are shared with Prism.
#include <llama.h>
#include <ggml-backend.h>
#include <algorithm>
#include <cassert>
#include <cstring>
#include <fstream>
#include <iostream>
#include <vector>
#include <string>

static void save(const std::string &name,const float *values,size_t words){
    std::ofstream file(name,std::ios::binary);
    file.write(reinterpret_cast<const char*>(values),words*sizeof(float));
    file.flush();
    assert(file);
}
struct observer {
    int position;
    static bool trace(ggml_tensor *t,bool ask,void *ptr){
        const std::string name=t->name;
        if(ask)return t->type==GGML_TYPE_F32&&ggml_is_contiguous(t)&&
            (name.starts_with("mtp_")||name.starts_with("attn_pregate-")||
             name.starts_with("hc_combine-")||name=="result_norm");
        std::vector<float> row(ggml_nelements(t));
        ggml_backend_tensor_get(t,row.data(),0,row.size()*sizeof(float));
        const auto id=std::to_string(static_cast<observer*>(ptr)->position);
        save(id+"."+name,row.data(),row.size());
        return true;
    }
};
int main(int argc,char **argv){
    assert(argc>5);
    auto plugin=ggml_backend_load(argv[1]);
    assert(plugin&&ggml_backend_reg_dev_count(plugin)>0);
    llama_backend_init();
    auto mp=llama_model_default_params();
    mp.n_gpu_layers=0;
    mp.load_mtp=true;
    auto *model=llama_model_load_from_file(argv[2],mp);
    assert(model&&llama_model_n_layer_nextn(model)>0);
    const auto vocab=llama_vocab_n_tokens(llama_model_get_vocab(model));
    const size_t width=llama_model_n_embd_out(model);
    const auto count=std::stoi(argv[4]);
    std::vector<llama_token> prompt;
    for(int i=5;i<argc;i++)prompt.push_back(std::stoi(argv[i]));
    assert(count>=int(prompt.size()));
    auto cp=llama_context_default_params();
    cp.n_ctx=count;
    cp.n_threads=cp.n_threads_batch=std::stoi(argv[3]);
    auto advance=[&](llama_context *ctx,llama_token token,llama_pos position,const float *hidden){
        auto *batch=llama_batch_ext_init(ctx);
        assert(batch);
        int index=llama_batch_ext_add_token(batch,0,token);
        assert(index>=0&&llama_batch_ext_set_pos(batch,index,&position));
        if(hidden)assert(llama_batch_ext_set_embd_state(batch,index,{hidden,1,width}));
        assert(llama_batch_ext_set_output_logits(batch,index,true));
        assert(llama_process(ctx,LLAMA_PROCESS_TYPE_DECODE,batch)==0);
        llama_batch_ext_free(batch);
        auto *scores=llama_get_logits_ith(ctx,-1);
        assert(scores);
        return scores;
    };
    auto best=[&](float *scores){return llama_token(std::max_element(scores,scores+vocab)-scores);};
    std::vector<std::vector<float>> seed;
    llama_token prediction=-1;
    auto *target=llama_init_from_model(model,cp);
    assert(target);
    llama_set_embeddings_nextn(target,true,false);
    for(size_t i=0;i<prompt.size();i++){
        prediction=best(advance(target,prompt[i],i,nullptr));
        const auto *h=llama_get_embeddings_nextn_ith(target,0);
        assert(h);
        seed.emplace_back(h,h+width);
        save(std::to_string(i)+".target",h,width);
    }
    llama_free(target);
    cp.ctx_type=LLAMA_CONTEXT_TYPE_MTP;
    observer watch{};
    std::vector<std::vector<float>> logits,states;
    for(bool observe:{false,true}){
        if(observe){cp.cb_eval=observer::trace;cp.cb_eval_user_data=&watch;}
        auto *draft=llama_init_from_model(model,cp);
        assert(draft);
        llama_set_embeddings_nextn(draft,true,false);
        llama_token next=prediction;
        std::vector<float> previous;
        for(int i=0;i<count;i++){
            watch.position=i;
            const auto id=unsigned(i+1)<prompt.size()?prompt[i+1]:next;
            const auto token=unsigned(i+1)==prompt.size()?prediction:id;
            const auto &input=unsigned(i)<seed.size()?seed[i]:previous;
            assert(input.size()==width);
            auto *scores=advance(draft,token,i,input.data());
            next=best(scores);
            auto *h=llama_get_embeddings_nextn_ith(draft,0);
            assert(h);
            previous.assign(h,h+width);
            if(observe){
                assert(!std::memcmp(scores,logits.at(i).data(),vocab*sizeof(float)));
                assert(!std::memcmp(h,states.at(i).data(),width*sizeof(float)));
                save(std::to_string(i)+".scores",scores,vocab);
                save(std::to_string(i)+".hidden",h,width);
                std::cout<<i<<" "<<token<<" "<<next<<std::endl;
            }else{
                logits.emplace_back(scores,scores+vocab);
                states.push_back(previous);
            }
        }
        llama_free(draft);
    }
    llama_model_free(model);
    llama_backend_free();
}

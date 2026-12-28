// Independent native reference for a raw UTF-8 completion. Only tokenized
// input crosses into the Prism run. Each executor feeds its own prediction
// back once to check that the entire successor supports continuation.
#include <llama.h>
#include <ggml-backend.h>
#include <algorithm>
#include <cassert>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <iterator>
#include <string>
#include <vector>

int main(int argc,char **argv) {
    assert(argc==4);
    const auto plugin=ggml_backend_load(argv[1]);
    assert(plugin&&ggml_backend_reg_dev_count(plugin)>0);
    llama_backend_init();
    auto mp=llama_model_default_params();
    mp.n_gpu_layers=0;
    auto *model=llama_model_load_from_file(argv[2],mp);
    assert(model);
    const auto *vocab=llama_model_get_vocab(model);
    const auto count=llama_vocab_n_tokens(vocab);
    const std::string text{std::istreambuf_iterator<char>(std::cin),{}};
    assert(!text.empty()&&text.size()<=INT32_MAX);
    const auto requested=llama_tokenize(vocab,text.data(),text.size(),nullptr,0,false,false);
    assert(requested<0&&requested!=INT32_MIN);
    std::vector<llama_token> ids(-requested);
    const auto n=llama_tokenize(vocab,text.data(),text.size(),ids.data(),ids.size(),false,false);
    assert(n>0&&size_t(n)==ids.size());
    std::ofstream prompt("inputs.txt");
    for(auto id:ids)prompt<<id<<' ';
    prompt<<std::endl;
    assert(prompt);
    auto cp=llama_context_default_params();
    cp.n_ctx=0;
    cp.n_threads=cp.n_threads_batch=std::stoi(argv[3]);
    auto *ctx=llama_init_from_model(model,cp);
    assert(ctx);
    llama_pos position=0;
    auto step=[&](llama_token token) {
        auto *batch=llama_batch_ext_init(ctx);
        assert(batch);
        const auto last=llama_batch_ext_add_token(batch,0,token);
        assert(last>=0);
        assert(llama_batch_ext_set_pos(batch,last,&position));
        assert(llama_batch_ext_set_output_logits(batch,last,true));
        assert(llama_process(ctx,LLAMA_PROCESS_TYPE_DECODE,batch)==0);
        llama_batch_ext_free(batch);
        ++position;
    };
    for(auto id:ids)step(id);
    auto result=[&](const char *name) {
        auto *scores=llama_get_logits_ith(ctx,-1);
        assert(scores);
        std::ofstream out(name,std::ios::binary);
        out.write(reinterpret_cast<const char*>(scores),count*sizeof(float));
        out.flush();
        assert(out);
        return llama_token(std::max_element(scores,scores+count)-scores);
    };
    step(result("prompt.logits"));
    result("continuation.logits");
    llama_free(ctx);
    llama_model_free(model);
    llama_backend_free();
}

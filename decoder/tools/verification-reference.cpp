// Native control for one-line greedy completion. The draft is conditioned
// only on the true next token and the corresponding target residual.
#include <llama.h>
#include <ggml-backend.h>
#include <algorithm>
#include <cassert>
#include <climits>
#include <fstream>
#include <iostream>
#include <iterator>
#include <string>
#include <vector>

static void write_row(std::string path,const float *data,size_t size){
    std::ofstream output(path,std::ios::binary);
    output.write(reinterpret_cast<const char*>(data),size*sizeof(float));
    output.flush();
    assert(output);
}

int main(int argc,char **argv){
    assert(argc==4);
    auto plugin=ggml_backend_load(argv[1]);
    assert(plugin&&ggml_backend_reg_dev_count(plugin)>0);
    llama_backend_init();
    auto mp=llama_model_default_params();
    mp.n_gpu_layers=0;
    mp.load_mtp=true;
    auto *model=llama_model_load_from_file(argv[2],mp);
    assert(model&&llama_model_n_layer_nextn(model)>0);
    const auto *vocab=llama_model_get_vocab(model);
    const int n=llama_vocab_n_tokens(vocab);
    const size_t width=llama_model_n_embd_out(model);
    const std::string prompt{std::istreambuf_iterator<char>(std::cin),{}};
    assert(!prompt.empty()&&prompt.size()<=INT_MAX);
    const auto required=llama_tokenize(vocab,prompt.data(),prompt.size(),nullptr,0,false,false);
    assert(required<0&&required!=INT_MIN);
    const auto count=-required;
    std::vector<llama_token> ids(count);
    assert(llama_tokenize(vocab,prompt.data(),prompt.size(),ids.data(),count,false,false)==count);
    std::ofstream inputs("inputs.txt");
    for(auto t:ids)inputs<<t<<' ';
    inputs<<std::endl;
    assert(inputs);
    auto cp=llama_context_default_params();
    cp.n_ctx=0;
    cp.n_threads=cp.n_threads_batch=std::stoi(argv[3]);
    auto compute=[&](llama_context *ctx,llama_token token,llama_pos pos,const float *h){
        auto *batch=llama_batch_ext_init(ctx);
        assert(batch);
        auto i=llama_batch_ext_add_token(batch,0,token);
        assert(i>=0&&llama_batch_ext_set_pos(batch,i,&pos));
        if(h)assert(llama_batch_ext_set_embd_state(batch,i,{h,1,width}));
        assert(llama_batch_ext_set_output_logits(batch,i,true));
        assert(llama_process(ctx,LLAMA_PROCESS_TYPE_DECODE,batch)==0);
        llama_batch_ext_free(batch);
        auto *scores=llama_get_logits_ith(ctx,-1);
        assert(scores);
        if(pos>=count-1)write_row(std::to_string(pos)+(h?".draft":".target"),scores,n);
        return llama_token(std::max_element(scores,scores+n)-scores);
    };
    auto *target=llama_init_from_model(model,cp);
    assert(target);
    llama_set_embeddings_nextn(target,true,false);
    std::ofstream text("completion.txt");
    for(llama_pos pos=0;;pos++){
        const auto predicted=compute(target,ids.at(pos),pos,nullptr);
        const auto *row=llama_get_embeddings_nextn_ith(target,0);
        assert(row);
        write_row(std::to_string(pos)+".residual",row,width);
        if(pos<count-1)continue;
        ids.push_back(predicted);
        if(llama_vocab_is_eog(vocab,predicted))break;
        int size=llama_token_to_piece(vocab,predicted,nullptr,0,0,false);
        assert(size<=0&&size!=INT_MIN);
        std::string piece(-size,' ');
        assert(llama_token_to_piece(vocab,predicted,piece.data(),piece.size(),0,false)==-size);
        text<<piece;
        // Preserve the whole terminal token, including all of its bytes.
        if(piece.find('\n')!=std::string::npos)break;
    }
    text.flush();
    assert(text);
    llama_free(target);
    std::ofstream tokens("tokens.txt");
    for(size_t i=count;i<ids.size();i++)tokens<<ids[i]<<' ';
    tokens<<std::endl;
    assert(tokens);
    cp.ctx_type=LLAMA_CONTEXT_TYPE_MTP;
    cp.n_ctx=ids.size()-1;
    auto *draft=llama_init_from_model(model,cp);
    assert(draft);
    std::vector<float> h(width);
    std::ofstream proposals("proposals.txt");
    // The terminal token has no pending successor to predict.
    for(size_t pos=0;pos+2<ids.size();pos++){
        std::ifstream row(std::to_string(pos)+".residual",std::ios::binary);
        row.read(reinterpret_cast<char*>(h.data()),width*sizeof(float));
        assert(row);
        const auto proposed=compute(draft,ids[pos+1],pos,h.data());
        if(pos>=size_t(count-1)){
            proposals<<proposed<<' ';
            std::cout<<pos<<" proposed "<<proposed<<" actual "<<ids[pos+2]<<std::endl;
        }
    }
    proposals<<std::endl;
    assert(proposals);
    llama_free(draft);
    llama_model_free(model);
    llama_backend_free();
}

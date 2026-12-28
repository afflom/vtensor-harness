// Read the checkpoint vocabulary independently of the executor. The
// caller provides a token stream on stdin and receives the raw bytes.
#include <llama.h>
#include <cstdint>
#include <iostream>
#include <vector>
#include <sstream>
#include <string>
#include <climits>

int main(int argc,char **argv) {
    if(argc!=2)return 1;
    llama_backend_init();
    auto params=llama_model_default_params();
    params.vocab_only=true;
    params.n_gpu_layers=0;
    auto *model=llama_model_load_from_file(argv[1],params);
    if(!model)return 1;
    const auto *vocab=llama_model_get_vocab(model);
    if(!vocab)return 1;
    std::vector<llama_token> tokens;
    std::string line;
    if(!std::getline(std::cin,line))return 1;
    std::istringstream input(line);
    while(input>>std::ws && !input.eof()){
        int64_t id;
        if(!(input>>id)||id<0||id>=llama_vocab_n_tokens(vocab)||tokens.size()==INT32_MAX)return 1;
        tokens.push_back(llama_token(id));
    }
    if(tokens.empty())return 1;
    auto decode=[&](char *data,int32_t bytes){
        return llama_detokenize(vocab,tokens.data(),int32_t(tokens.size()),data,bytes,false,false);
    };
    const auto needed=decode(nullptr,0);
    if(needed>0||needed==INT32_MIN)return 1;
    if(needed<0){
        std::vector<char> text(-needed);
        if(decode(text.data(),int32_t(text.size()))!=-needed)return 1;
        std::cout.write(text.data(),text.size());
    }
    llama_model_free(model);
    llama_backend_free();
    return std::cout?0:1;
}

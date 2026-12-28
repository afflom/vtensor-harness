// Independent token-piece view for checking an explicit one-line request.
#include <llama.h>
#include <cstdint>
#include <cassert>
#include <climits>
#include <iostream>
#include <string>

int main(int argc,char **argv){
    assert(argc==2);
    llama_backend_init();
    auto p=llama_model_default_params();
    p.vocab_only=true;
    p.n_gpu_layers=0;
    auto *model=llama_model_load_from_file(argv[1],p);
    assert(model);
    auto *vocab=llama_model_get_vocab(model);
    assert(vocab);
    for(llama_token id=0;id<llama_vocab_n_tokens(vocab);id++){
        const int size=llama_token_to_piece(vocab,id,nullptr,0,0,false);
        assert(size<=0&&size!=INT_MIN);
        std::string piece(-size,' ');
        assert(llama_token_to_piece(vocab,id,piece.data(),piece.size(),0,false)==-size);
        const uint32_t bytes=piece.size();
        for(size_t b=0;b<sizeof(bytes);b++)std::cout.put((bytes>>(8*b))&0xff);
        std::cout.put(llama_vocab_is_eog(vocab,id));
        std::cout.write(piece.data(),piece.size());
    }
    std::cout.flush();
    assert(std::cout);
    llama_model_free(model);
    llama_backend_free();
}

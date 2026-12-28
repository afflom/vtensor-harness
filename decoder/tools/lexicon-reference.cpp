// The paired language implementation and its Unicode tables are linked
// only by this build-time reference. Cases and pieces are length framed.
#include <llama.h>
#include "unicode.h"
#include "unicode-data.h"
#include <cassert>
#include <climits>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <limits>
#include <string>
#include <vector>

static void word(std::ostream &out, uint32_t v) {
    for (unsigned i = 0; i < sizeof(v); i++) out.put((v >> (CHAR_BIT*i)) & UCHAR_MAX);
}
static void domain() {
    std::cout << "{\"alphabet\":\"";
    for (unsigned i=0;i<=UCHAR_MAX;i++){
        auto c=unicode_byte_to_utf8(i);
        if(c=="\\" || c=="\"")std::cout << '\\';
        std::cout << c;
    }
    std::cout << "\",\"ranges\":[";
    char last = 0;
    for(uint32_t cp=0;cp<MAX_CODEPOINTS;cp++){
        const auto f=unicode_cpt_flags_from_cpt(cp);
        const char kind=f.is_number?'N':f.is_letter||f.is_accent_mark?'L':f.is_whitespace?'S':'P';
        if(kind!=last){
            if(last)std::cout << ',';
            std::cout << '[' << cp << ",\"" << kind << "\"]";
            last=kind;
        }
    }
    std::cout << "],\"lower\":[";
    bool first=true;
    for(uint32_t cp=0;cp<MAX_CODEPOINTS;cp++){
        const auto next=unicode_tolower(cp);
        if(next==cp||next>'z'||next<'a')continue;
        if(!first)std::cout << ',';
        std::cout << '[' << cp << ',' << next << ']';
        first=false;
    }
    std::cout << "]}\n";
    assert(std::cout);
}
int main(int argc,char **argv){
    if(argc==1){domain();return 0;}
    assert(argc==3);
    llama_backend_init();
    auto opts=llama_model_default_params();
    opts.n_gpu_layers=0;
    opts.vocab_only=true;
    auto *model=llama_model_load_from_file(argv[1],opts);
    assert(model);
    const auto *vocab=llama_model_get_vocab(model);
    std::ofstream pieces(argv[2],std::ios::binary);
    for(llama_token i=0;i<llama_vocab_n_tokens(vocab);i++){
        const auto size=llama_token_to_piece(vocab,i,nullptr,0,0,false);
        assert(size<=0&&size!=INT_MIN);
        std::string piece(-size,' ');
        assert(llama_token_to_piece(vocab,i,piece.data(),piece.size(),0,false)==-size);
        word(pieces,piece.size());
        pieces.put(llama_vocab_is_eog(vocab,i));
        pieces.write(piece.data(),piece.size());
    }
    pieces.flush();
    assert(pieces);
    std::vector<llama_token> ids;
    while(std::cin.peek()!=EOF){
        uint32_t len=0;
        for(unsigned i=0;i<sizeof(len);i++){
            auto c=std::cin.get();
            assert(c!=EOF);
            len|=uint32_t(c)<<(CHAR_BIT*i);
        }
        assert(len<=INT_MAX);
        std::string input(len,' ');
        std::cin.read(input.data(),len);
        assert(std::cin);
        ids.resize(input.size());
        auto n=llama_tokenize(vocab,input.data(),len,ids.data(),ids.size(),false,false);
        assert(n>=0&&size_t(n)<=ids.size());
        word(std::cout,n);
        for(int32_t i=0;i<n;i++)word(std::cout,ids[i]);
    }
    std::cout.flush();
    assert(std::cout);
    llama_model_free(model);
    llama_backend_free();
}

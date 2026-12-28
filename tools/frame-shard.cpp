// A stream of independent Zstandard frames. Physical frame boundaries
// come from the codec. Logical coordinates always refer to decoded bytes.
#define ZSTD_STATIC_LINKING_ONLY
#include <zstd.h>
#include <fstream>
#include <iostream>
#include <vector>

int main(int argc,char** argv){
    if(argc!=2)return 1;
    std::ios::sync_with_stdio(false);
    std::ofstream map(argv[1]);
    const auto level=ZSTD_defaultCLevel();
    const auto params=ZSTD_getCParams(level,ZSTD_CONTENTSIZE_UNKNOWN,0);
    std::vector<char> input(size_t{1}<<params.windowLog);
    std::vector<char> output(ZSTD_compressBound(input.size()));
    auto* ctx=ZSTD_createCCtx();
    if(!ctx)return 1;
    while(std::cin.read(input.data(),input.size())||std::cin.gcount()){
        auto n=std::cin.gcount();
        auto bytes=ZSTD_compressCCtx(ctx,output.data(),output.size(),input.data(),n,level);
        if(ZSTD_isError(bytes))return 1;
        std::cout.write(output.data(),bytes);
        map<<n<<' '<<bytes<<'\n';
        if(!std::cout||!map)return 1;
    }
    ZSTD_freeCCtx(ctx);
    return !(std::cin.eof()&&map.flush()&&std::cout.flush());
}

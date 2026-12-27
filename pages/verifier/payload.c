// Compile the upstream four-lane implementation to WebAssembly SIMD128.
// The upstream implementation owns both the lane geometry and the tree.
#include "blake3_sse41.c"
#undef MAX_SIMD_DEGREE
#define MAX_SIMD_DEGREE DEGREE
#define blake3_simd_degree() DEGREE
#define blake3_compress_in_place blake3_compress_in_place_sse41
#define blake3_compress_xof blake3_compress_xof_sse41
#define blake3_hash_many blake3_hash_many_sse41
#include "blake3.c"

void blake3_xof_many(const uint32_t cv[8],const uint8_t block[BLAKE3_BLOCK_LEN],
    uint8_t len,uint64_t counter,uint8_t flags,uint8_t *out,size_t count) {
    for(size_t i=0;i<count;++i)
        blake3_compress_xof(cv,block,len,counter+i,flags,out+i*BLAKE3_BLOCK_LEN);
}

static blake3_hasher hash;
static uint8_t digest[BLAKE3_OUT_LEN];
extern unsigned char __heap_base;
#define API(name) __attribute__((export_name(#name)))
API(begin) uint8_t *begin(void) {blake3_hasher_init(&hash);return &__heap_base;}
API(stripe) size_t stripe(void) {return BLAKE3_CHUNK_LEN*DEGREE;}
API(update) void update(size_t len) {blake3_hasher_update(&hash,&__heap_base,len);}
API(finish) uint8_t *finish(void) {blake3_hasher_finalize(&hash,digest,sizeof digest);return digest;}
API(length) size_t length(void) {return sizeof digest;}

// Synchronous physical realization of the CPU type-trait contraction.
// JS owns all spans and decides which rows participate. No pointer escapes.
#include <node_api.h>
#include <dlfcn.h>
#include <ggml-cpu.h>
#include <cmath>
#include <climits>
#include <cstring>
#include <cstdint>
#include <numeric>

namespace {
void require(bool ok) { if (!ok) throw "Invalid encoded row contract"; }
void checked(napi_status status) { require(status == napi_ok); }

int integer(napi_env env, napi_value value) {
    double n;
    checked(napi_get_value_double(env, value, &n));
    require(n >= 0 && n <= INT_MAX && n == std::floor(n));
    return static_cast<int>(n);
}

struct Span {
    unsigned char *data;
    size_t bytes;
    Span(napi_env env, napi_value value, napi_typedarray_type expected) {
        napi_typedarray_type type;
        size_t length;
        void *ptr;
        checked(napi_get_typedarray_info(env,value,&type,&length,&ptr,nullptr,nullptr));
        require(type == expected && ptr && length);
        data = static_cast<unsigned char *>(ptr);
        bytes = length * (type == napi_float32_array ? sizeof(float) : sizeof(uint8_t));
        if (type == napi_float32_array) require(aligned(alignof(float)));
    }
    bool aligned(size_t n) const { return uintptr_t(data) % n == 0; }
    bool separate(const Span &b) const {
        return uintptr_t(data+bytes) <= uintptr_t(b.data) || uintptr_t(b.data+b.bytes) <= uintptr_t(data);
    }
};

struct Geometry {
    int width;
    const ggml_type_traits_cpu *cpu;
    ggml_type input;
    ggml_from_float_t encode;
    size_t stride, packed;
    Geometry(napi_env env, napi_value format, napi_value columns) {
        int tag = integer(env,format);
        width = integer(env,columns);
        require(tag < GGML_TYPE_COUNT && width > 0);
        const auto type = static_cast<ggml_type>(tag);
        const auto *traits = ggml_get_type_traits(type);
        require(traits && traits->blck_size > 0 && width % traits->blck_size == 0);
        cpu = ggml_get_type_traits_cpu(type);
        require(cpu && cpu->vec_dot);
        input = cpu->vec_dot_type;
        const auto block = ggml_blck_size(input);
        require(block > 0 && width % block == 0);
        encode = ggml_get_type_traits_cpu(input)->from_float;
        require(encode || input == GGML_TYPE_F32);
        stride = ggml_row_size(type,width);
        packed = ggml_row_size(input,width);
        require(stride && packed);
    }
};

enum class Operation { Layout, Encode, Contract };
template<Operation op>
napi_value run(napi_env env, napi_callback_info info) {
    try {
        constexpr size_t count = op == Operation::Layout ? 2 : op == Operation::Encode ? 4 : 5;
        napi_value args[count],out;
        size_t n = count;
        checked(napi_get_cb_info(env,info,&n,args,nullptr,nullptr));
        require(n == count);
        const Geometry g(env,args[0],args[1]);
        if constexpr (op == Operation::Layout) {
            checked(napi_create_object(env,&out));
            auto set = [&](const char *name,size_t number) {
                napi_value value;
                checked(napi_create_double(env,static_cast<double>(number),&value));
                checked(napi_set_named_property(env,out,name,value));
            };
            set("stride",g.stride);
            set("input",g.packed);
            set("codec",g.input);
            set("alignment",GGML_MEM_ALIGN);
        } else {
            const Span packed(env,args[2],napi_uint8_array);
            require(packed.bytes == g.packed && packed.aligned(GGML_MEM_ALIGN));
            if constexpr (op == Operation::Encode) {
                const Span x(env,args[3],napi_float32_array);
                require(x.bytes == size_t(g.width)*sizeof(float) && x.separate(packed));
                if (g.input == GGML_TYPE_F32) std::memcpy(packed.data,x.data,x.bytes);
                else g.encode(reinterpret_cast<const float *>(x.data),packed.data,g.width);
            } else {
                const Span w(env,args[3],napi_uint8_array), y(env,args[4],napi_float32_array);
                require(w.aligned(std::gcd(size_t(GGML_MEM_ALIGN),g.stride)) && w.bytes % g.stride == 0);
                require(w.bytes/g.stride == y.bytes/sizeof(float));
                require(w.separate(packed) && w.separate(y) && packed.separate(y));
                float *result = reinterpret_cast<float *>(y.data);
                for (size_t i=0; i<w.bytes/g.stride; ++i) {
                    g.cpu->vec_dot(g.width,result+i,0,w.data+i*g.stride,0,packed.data,0,1);
                    require(std::isfinite(result[i]));
                }
            }
            checked(napi_get_undefined(env,&out));
        }
        return out;
    } catch (const char *message) {
        napi_throw_error(env,nullptr,message);
        return nullptr;
    }
}
}
NAPI_MODULE_INIT() {
    ggml_cpu_init();
    auto bind = [&](const char *name,napi_callback fn) {
        napi_value value;
        return napi_create_function(env,name,NAPI_AUTO_LENGTH,fn,nullptr,&value)==napi_ok &&
               napi_set_named_property(env,exports,name,value)==napi_ok;
    };
    if (!bind("layout",run<Operation::Layout>) || !bind("encode",run<Operation::Encode>) ||
        !bind("contract",run<Operation::Contract>)) return nullptr;
    auto library = [&](const char *name,auto symbol) {
        Dl_info object{};
        napi_value value;
        return dladdr(reinterpret_cast<void *>(symbol),&object) && object.dli_fname &&
               napi_create_string_utf8(env,object.dli_fname,NAPI_AUTO_LENGTH,&value)==napi_ok &&
               napi_set_named_property(env,exports,name,value)==napi_ok;
    };
    if (!library("ggml-cpu",ggml_get_type_traits_cpu) ||
        !library("ggml-base",ggml_get_type_traits)) return nullptr;
    return exports;
}

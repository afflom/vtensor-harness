// Linux observation of a borrowed operand. No address, byte or access
// capability escapes this synchronous call. mincore does not fault it in.
#include <node_api.h>
#include <sys/mman.h>
#include <unistd.h>
#include <cstdint>
#include <vector>
#include <algorithm>

namespace {
void check(napi_status s) {
    if (s != napi_ok) throw "Invalid page observation";
}
napi_value observe(napi_env env, napi_callback_info info) {
    try {
        size_t argc=1, bytes;
        napi_value arg, result;
        napi_typedarray_type type;
        void *data;
        check(napi_get_cb_info(env,info,&argc,&arg,nullptr,nullptr));
        if (!argc) throw "Missing operand";
        check(napi_get_typedarray_info(env,arg,&type,&bytes,&data,nullptr,nullptr));
        if (type!=napi_uint8_array || !bytes || !data) throw "Expected live byte span";
        const long size = sysconf(_SC_PAGESIZE);
        if (size<=0) throw "Page size unavailable";
        const size_t page=size, offset=uintptr_t(data)%page;
        if (bytes>SIZE_MAX-offset) throw "Invalid page range";
        const size_t length=offset+bytes;
        std::vector<unsigned char> pages(1+(length-1)/page);
        if (mincore(reinterpret_cast<void*>(uintptr_t(data)-offset),length,pages.data()))
            throw "Unable to observe physical backing";
        size_t missing=0, remaining=bytes, room=page-offset;
        for (auto flags:pages) {
            const auto n=std::min(remaining,room);
            if (!(flags&1)) missing+=n;
            remaining-=n;
            room=page;
        }
        check(napi_create_double(env,double(missing),&result));
        return result;
    } catch (const char *reason) {
        napi_throw_error(env,nullptr,reason);
    } catch (...) {
        napi_throw_error(env,nullptr,"Page observation unavailable");
    }
    return nullptr;
}
}
NAPI_MODULE_INIT() {
    napi_value fn;
    if (napi_create_function(env,"missing",NAPI_AUTO_LENGTH,observe,nullptr,&fn)!=napi_ok)
        return nullptr;
    return fn;
}

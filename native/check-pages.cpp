// Build with the pinned GGML host headers and run with the admitted Linux provider.
#include <ggml-backend.h>
#include <sys/mman.h>
#include <unistd.h>
#include <algorithm>
#include <cassert>
#include <cstdint>
#include <cstdio>
#include <vector>

int main(int argc, char **argv) {
    assert(argc == 2);
    auto reg = ggml_backend_load(argv[1]);
    assert(reg);
    auto backend = ggml_backend_dev_init(ggml_backend_reg_dev_get(reg, 0), nullptr);
    assert(backend);
    const auto page = sysconf(_SC_PAGESIZE);
    assert(page > 0);
    const size_t pages = 256;
    auto buffer = ggml_backend_alloc_buffer(backend, page * pages);
    assert(buffer);
    auto base = static_cast<uint8_t *>(ggml_backend_buffer_get_base(buffer));
    assert(base && reinterpret_cast<uintptr_t>(base) % page == 0);
    std::vector<unsigned char> state(pages);
    auto resident = [&]() {
        int rc = mincore(base, pages * page, state.data());
        assert(rc == 0);
        return std::count_if(state.begin(), state.end(), [](auto flag){ return flag & 1; });
    };
    assert(resident() == 0);
    base[0] = 1;
    base[(pages-1)*page] = 2;
    assert(resident() == 2);
    ggml_backend_buffer_clear(buffer, 0);
    assert(resident() == 0);
    assert(base == ggml_backend_buffer_get_base(buffer));
    assert(base[0] == 0 && base[(pages-1)*page] == 0);
    ggml_backend_buffer_clear(buffer, 23);
    assert(std::all_of(base, base + page*pages, [](auto v){ return v == 23; }));
    ggml_backend_buffer_free(buffer);
    ggml_backend_free(backend);
    std::puts("Stable vTensor buffer. Zero resident pages at allocation, two after writes, zero after clear.");
}

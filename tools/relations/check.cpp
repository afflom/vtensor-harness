// Independent end-to-end GGML graph checks. Use the same coordinate oracle
// for every provider, with no session data or checkpoint contents.
#include "ggml.h"
#include "ggml-backend.h"
#include "ggml-alloc.h"
#include <cassert>
#include <chrono>
#include <vector>
#include <cstring>
#include <cstdlib>
#include <cstdio>
#include <limits>

#ifdef NDEBUG
#error Build with assertions enabled
#endif

int main(int argc, char **argv) {
    assert(argc == 5);
    auto reg = ggml_backend_load(argv[1]);
    assert(reg);
    auto backend = ggml_backend_dev_init(ggml_backend_reg_dev_get(reg, 0), nullptr);
    assert(backend);
    const int64_t width = std::atoll(argv[2]), rows = std::atoll(argv[3]), visits = std::atoll(argv[4]);
    assert(width > 0 && rows > 0 && visits > 0 && rows <= INT32_MAX &&
           width <= INT64_MAX / rows / 2 / int(sizeof(float)));
    for (auto type : {GGML_TYPE_F16, GGML_TYPE_F32, GGML_TYPE_BF16}) {
        auto ctx = ggml_init({ggml_graph_overhead() + 4*ggml_tensor_overhead(), nullptr, true});
        assert(ctx);
        auto table = ggml_new_tensor_2d(ctx, type, width*2, rows);
        auto view = ggml_view_2d(ctx, table, width, rows, table->nb[1], ggml_row_size(type, width));
        auto ids = ggml_new_tensor_1d(ctx, GGML_TYPE_I32, rows);
        auto out = ggml_get_rows(ctx, view, ids);
        auto graph = ggml_new_graph(ctx);
        ggml_build_forward_expand(graph, out);
        auto buf = ggml_backend_alloc_ctx_tensors(ctx, backend);
        assert(buf);
        std::vector<int32_t> index(rows);
        for (int64_t i = 0; i < rows; ++i) index[i] = i%3 == 0 ? 0 : rows-1-i;
        ggml_backend_tensor_set(ids, index.data(), 0, ggml_nbytes(ids));
        std::vector<float> input(ggml_nelements(table)), result(ggml_nelements(out));
        // Binary fractions exact in every tested storage alphabet.
        for (size_t i = 0; i < input.size(); ++i) input[i] = float(int(i%257)-128)/128;
        if (type == GGML_TYPE_F32) ggml_backend_tensor_set(table, input.data(), 0, ggml_nbytes(table));
        if (type == GGML_TYPE_F16) {
            std::vector<ggml_fp16_t> words(input.size());
            ggml_fp32_to_fp16_row(input.data(), words.data(), input.size());
            ggml_backend_tensor_set(table, words.data(), 0, ggml_nbytes(table));
        }
        if (type == GGML_TYPE_BF16) {
            std::vector<ggml_bf16_t> words(input.size());
            ggml_fp32_to_bf16_row(input.data(), words.data(), input.size());
            ggml_backend_tensor_set(table, words.data(), 0, ggml_nbytes(table));
        }
        auto start = std::chrono::steady_clock::now();
        for (int64_t j = 0; j < visits; ++j)
            assert(ggml_backend_graph_compute(backend, graph) == GGML_STATUS_SUCCESS);
        double ms = std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now()-start).count();
        ggml_backend_tensor_get(out, result.data(), 0, ggml_nbytes(out));
        for (int64_t i = 0; i < rows; ++i)
            assert(!memcmp(&input[(2LL*index[i]+1)*width], &result[i*width], width*sizeof(float)));
        printf("%s %.6f\n", ggml_type_name(type), ms);
        ggml_backend_buffer_free(buf);
        ggml_free(ctx);
    }
    ggml_backend_free(backend);
}

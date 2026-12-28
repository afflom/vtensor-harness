// Test geometry exercises several independent columns and a partial SIMD
// tile of rows. Both targets read the same binary32 samples from disk.
#include "ggml.h"
#include <cassert>
#include <ctime>
#include <cstdlib>
#include <random>
#include <cstdio>
#include <cstring>
#include <cmath>
#include <vector>
#include <string>
#ifdef __EMSCRIPTEN__
#include "ggml-cpu.h"
#include "ggml-cpu/quants.h"
extern "C" void vtensor_gather(const ggml_tensor *, void *, const void *, size_t,
                               int64_t, int64_t, int64_t, int) {
    std::abort(); // these operands must be resident
}
#endif
#include "ggml-backend.h"
#include "ggml-alloc.h"

static constexpr int rows = 23, samples = 7;
struct Case {
    ggml_type type;
    int cols;
    std::string name;
};

static std::vector<Case> cases() {
    std::vector<Case> result;
    auto * file = fopen("cases", "r");
    assert(file);
    int type, cols;
    while (fscanf(file, "%d %d", &type, &cols) == 2) {
        assert(type >= 0 && type < GGML_TYPE_COUNT && cols > 0);
        result.push_back({ggml_type(type), cols, std::to_string(type)+"-"+std::to_string(cols)});
    }
    fclose(file);
    assert(!result.empty());
    return result;
}

static void emit(float value) {
    assert(std::isfinite(value));
    uint32_t word;
    memcpy(&word, &value, sizeof(word));
    printf("%08x\n", word);
}

static void load(const char * file, void * data, size_t bytes) {
    auto * input = fopen(file, "rb");
    assert(input && fread(data, 1, bytes, input) == bytes);
    fclose(input);
}

// Deliberately odd fixture geometry exposes tail lanes and broadcasting.
static void preprocessing(ggml_backend_t backend) {
    puts("preprocessing");
    constexpr int width = samples, hc = 3, tokens = 2;
    auto ctx = ggml_init({ggml_graph_overhead()+8*ggml_tensor_overhead(),nullptr,true});
    assert(ctx);
    auto x = ggml_new_tensor_3d(ctx, GGML_TYPE_F32,width,hc,tokens);
    auto g = ggml_dup_tensor(ctx,x);
    auto w = ggml_new_tensor_2d(ctx,GGML_TYPE_F32,hc,tokens);
    auto norm = ggml_rms_norm(ctx,x,0.00001f);
    auto gated = ggml_dsv4_hc_pre_gated(ctx,norm,g,0.25f);
    auto shared = ggml_dsv4_hc_pre(ctx,norm,w);
    auto graph = ggml_new_graph(ctx);
    ggml_build_forward_expand(graph,gated);
    ggml_build_forward_expand(graph,shared);
    auto buffer = ggml_backend_alloc_ctx_tensors(ctx,backend);
    assert(buffer);
    std::minstd_rand random;
    for (auto t : {x,g,w}) {
        std::vector<float> data(ggml_nelements(t));
        for (auto & v : data) v = float(random())/float(random.max())-0.5f;
        ggml_backend_tensor_set(t,data.data(),0,ggml_nbytes(t));
    }
    assert(ggml_backend_graph_compute(backend,graph)==GGML_STATUS_SUCCESS);
    for (auto t : {norm,gated,shared}) {
        std::vector<float> data(ggml_nelements(t));
        ggml_backend_tensor_get(t,data.data(),0,ggml_nbytes(t));
        for (auto v : data) emit(v);
    }
    ggml_backend_buffer_free(buffer);
    ggml_free(ctx);
}

// Test both projections, including reuse of the first token's updated state.
static void recurrent(ggml_backend_t backend) {
    unsigned width;
    load("state", &width, sizeof width);
    assert(width);
    constexpr int steps = 2;
    auto ctx = ggml_init({ggml_graph_overhead()+7*ggml_tensor_overhead(),nullptr,true});
    assert(ctx);
    auto input = [&](int n){return ggml_new_tensor_3d(ctx, GGML_TYPE_F32,n,1,steps);};
    auto q = input(width), k = input(width), v = input(width), g = input(1), beta = input(1);
    auto state = ggml_new_tensor_2d(ctx, GGML_TYPE_F32,width,width);
    auto y = ggml_gated_delta_net(ctx,q,k,v,g,beta,state,1);
    auto graph = ggml_new_graph(ctx);
    ggml_build_forward_expand(graph,y);
    auto buffer = ggml_backend_alloc_ctx_tensors(ctx,backend);
    assert(buffer);
    std::minstd_rand random;
    for (auto x : {q,k,v,g,beta,state}) {
        std::vector<float> values(ggml_nelements(x));
        for (auto & value : values) {
            // Vary signs and exponents with identical binary input on each host.
            value = float(random()) / float(random.max()) - 0.5f;
            if (x==g) value = -fabsf(value);
            if (x==beta) value = fabsf(value);
        }
        ggml_backend_tensor_set(x,values.data(),0,ggml_nbytes(x));
    }
    assert(ggml_backend_graph_compute(backend,graph) == GGML_STATUS_SUCCESS);
    std::vector<float> out(ggml_nelements(y));
    ggml_backend_tensor_get(y,out.data(),0,ggml_nbytes(y));
    puts("recurrent");
    for (float value : out) emit(value);
    ggml_backend_buffer_free(buffer);
    ggml_free(ctx);
}

#ifdef __EMSCRIPTEN__
extern "C" ggml_tensor * prism_route(ggml_context *, ggml_tensor *, int64_t);
extern "C" void prism_offer(size_t);
// Exercise the graph dispatcher as well as the isolated row callback.
// Alternate between the original matrix and a second one in reverse row order.
static void check_visits(ggml_backend_t backend, ggml_type type, int cols,
                         const std::vector<uint8_t> & weights, const std::vector<float> & input,
                         const std::vector<float> & expected, bool routed, bool fused = false) {
    constexpr int experts = 2;
    auto * ctx = ggml_init({ggml_graph_overhead()+(routed ? 5 : 3)*ggml_tensor_overhead(),nullptr,true});
    assert(ctx);
    const int height = fused ? rows*2 : rows;
    auto * w = ggml_new_tensor_3d(ctx, type, cols, height, routed ? experts : 1);
    auto * x = ggml_new_tensor_3d(ctx, GGML_TYPE_F32, cols, routed ? 1 : samples, routed ? samples : 1);
    auto * ids = routed ? ggml_new_tensor_2d(ctx, GGML_TYPE_I32, 1, samples) : nullptr;
    auto * y = routed ? ggml_mul_mat_id(ctx, w, x, ids) : ggml_mul_mat(ctx, w, x);
    prism_offer(w->nb[2]);
    if(routed) y->src[5]=prism_route(ctx,ids,w->ne[2]);
    auto * graph = ggml_new_graph(ctx);
    ggml_build_forward_expand(graph, y);
    auto buffer = ggml_backend_alloc_ctx_tensors(ctx, backend);
    assert(buffer);
    ggml_backend_tensor_set(w, weights.data(), 0, weights.size());
    ggml_backend_tensor_set(x, input.data(), 0, ggml_nbytes(x));
    int32_t selected[samples] = {};
    if (routed) {
        for (int j = 0; j < samples; ++j) selected[j] = j % experts;
        ggml_backend_tensor_set(ids, selected, 0, sizeof(selected));
        // Each fused block stores gate and up consecutively. Reverse one
        // leg per expert so exchanging the two roles cannot pass by alias.
        for (int e = 0; e < experts; ++e) {
            for (int i = 0; i < height; ++i) {
                const int index = i % rows;
                const int source = (e != i / rows) ? rows-1-index : index;
                ggml_backend_tensor_set(w, weights.data() + source*w->nb[1],
                                        e*w->nb[2] + i*w->nb[1], w->nb[1]);
            }
        }
    }
    assert(ggml_backend_graph_compute(backend,graph)==GGML_STATUS_SUCCESS);
    std::vector<float> got(height * samples);
    ggml_backend_tensor_get(y, got.data(), 0, ggml_nbytes(y));
    for (int j = 0; j < samples; ++j) {
        for (int i = 0; i < height; ++i) {
            const int index = i % rows;
            const int row = selected[j] != i / rows ? rows-1-index : index;
            assert(!memcmp(&got[j*height+i], &expected[j*rows+row], sizeof(float)));
        }
    }
    ggml_backend_buffer_free(buffer);
    ggml_free(ctx);
}

int main() {
    ggml_cpu_init();
    auto backend = ggml_backend_cpu_init();
    assert(backend);
    for (const auto & [type, cols, name] : cases()) {
        std::vector<float> input(samples * cols);
        load((name+".input").c_str(), input.data(), input.size()*sizeof(float));
        const auto stride = ggml_row_size(type, cols);
        std::vector<uint8_t> weights(rows * stride);
        load(name.c_str(), weights.data(), weights.size());
        const auto * traits = ggml_get_type_traits_cpu(type);
        auto encode = ggml_get_type_traits_cpu(traits->vec_dot_type)->from_float;
        std::vector<float> expected;
        std::vector<uint8_t> encoded(ggml_row_size(traits->vec_dot_type,cols));
        for (int j = 0; j < samples; ++j) {
            encode(input.data()+j*cols, encoded.data(), cols);
            for (int i = 0; i < rows; ++i) {
                float value;
                traits->vec_dot(cols, &value, 0, weights.data()+i*stride, 0, encoded.data(), 0, 1);
                expected.push_back(value);
                emit(value);
            }
        }
        check_visits(backend, type, cols, weights, input, expected, false);
        check_visits(backend, type, cols, weights, input, expected, true);
        if (type == GGML_TYPE_IQ3_S || type == GGML_TYPE_IQ3_XXS) {
            check_visits(backend, type, cols, weights, input, expected, true, true);
            std::fprintf(stderr, "verified %d fused projection words for %s\n", samples*rows*2, name.c_str());
        }
    }
    recurrent(backend);
    preprocessing(backend);
    ggml_backend_free(backend);
}
#else
// Exercise a padded source row, a nonzero selected index and a dense,
// reshaped copy. The reference is a byte span, including signed zero.
static void transfers(ggml_backend_t backend) {
    constexpr size_t width = samples, pitch = width + 1;
    auto * ctx = ggml_init({ggml_graph_overhead()+8*ggml_tensor_overhead(),nullptr,true});
    assert(ctx);
    auto * data = ggml_new_tensor_2d(ctx, GGML_TYPE_F32, pitch, rows);
    auto * view = ggml_view_2d(ctx, data, width, rows, data->nb[1], sizeof(float));
    auto * index = ggml_new_tensor_1d(ctx, GGML_TYPE_I32, 1);
    auto * selected = ggml_get_rows(ctx, view, index);
    auto * target = ggml_new_tensor_2d(ctx, GGML_TYPE_F32, 1, width);
    auto * result = ggml_cpy(ctx, selected, target);
    auto * packed = ggml_cont_1d(ctx, view, rows * width);
    auto * graph = ggml_new_graph(ctx);
    ggml_build_forward_expand(graph,result);
    ggml_build_forward_expand(graph,packed);
    auto buffer = ggml_backend_alloc_ctx_tensors(ctx,backend);
    assert(buffer);
    std::vector<float> source(pitch*rows), captured(width);
    for (size_t i=0;i<source.size();++i) source[i]=float(i);
    source[1]=-0.0f;
    ggml_backend_tensor_set(data,source.data(),0,ggml_nbytes(data));
    for (const int32_t id : {rows-1,0,rows/2}) {
        ggml_backend_tensor_set(index,&id,0,sizeof(id));
        assert(ggml_backend_graph_compute(backend,graph)==GGML_STATUS_SUCCESS);
        ggml_backend_tensor_get(result,captured.data(),0,ggml_nbytes(result));
        assert(!memcmp(captured.data(),source.data()+id*pitch+1,width*sizeof(float)));
        std::vector<float> flattened(width*rows);
        ggml_backend_tensor_get(packed,flattened.data(),0,ggml_nbytes(packed));
        for (int row=0;row<rows;++row)
            assert(!memcmp(flattened.data()+row*width,source.data()+row*pitch+1,width*sizeof(float)));
    }
    ggml_backend_buffer_free(buffer);
    ggml_free(ctx);
}
static void save(const char * file, const void * data, size_t bytes) {
    auto * out = fopen(file, "wb");
    assert(out && fwrite(data, 1, bytes, out) == bytes);
    fclose(out);
}

int main(int argc, char ** argv) {
    if (argc == 1) {
        for (auto & [type,cols,name] : cases())
            printf("%s %s %zu %zu\n", name.c_str(), ggml_type_name(type), rows * ggml_row_size(type, cols), ggml_row_size(type, cols));
        return 0;
    }
    auto reg = ggml_backend_load(argv[1]);
    assert(reg);
    auto backend = ggml_backend_dev_init(ggml_backend_reg_dev_get(reg,0),nullptr);
    assert(backend);
    transfers(backend);
    for (const auto & [type, cols, name] : cases()) {
        std::vector<float> input(samples * cols), out(samples * rows);
        for (size_t i = 0; i < input.size(); ++i) input[i] = sinf(i*.013f);
        save((name+".input").c_str(), input.data(), input.size()*sizeof(float));
        auto * ctx = ggml_init({ggml_graph_overhead()+3*ggml_tensor_overhead(),nullptr,true});
        assert(ctx);
        auto * weights = ggml_new_tensor_2d(ctx, type, cols, rows);
        auto * x = ggml_new_tensor_2d(ctx, GGML_TYPE_F32, cols, samples);
        auto * y = ggml_mul_mat(ctx, weights, x);
        auto * graph = ggml_new_graph(ctx);
        ggml_build_forward_expand(graph,y);
        auto buffer = ggml_backend_alloc_ctx_tensors(ctx,backend);
        assert(buffer);
        std::vector<uint8_t> bytes(ggml_nbytes(weights));
        load(name.c_str(), bytes.data(), bytes.size());
        ggml_backend_tensor_set(weights, bytes.data(), 0, bytes.size());
        ggml_backend_tensor_set(x, input.data(), 0, ggml_nbytes(x));
        const auto start = std::clock();
        assert(ggml_backend_graph_compute(backend,graph) == GGML_STATUS_SUCCESS);
        ggml_backend_tensor_get(y, out.data(), 0, ggml_nbytes(y));
        const auto finish = std::clock();
        if (argc > 2) {
            auto * log = fopen(argv[2], "a");
            assert(log && start != std::clock_t(-1) && finish != std::clock_t(-1));
            fprintf(log,"%s %.9f\n",name.c_str(),double(finish-start)/CLOCKS_PER_SEC);
            fclose(log);
        }
        for (float value : out) emit(value);
        ggml_backend_buffer_free(buffer);
        ggml_free(ctx);
    }
    recurrent(backend);
    preprocessing(backend);
    ggml_backend_free(backend);
}
#endif

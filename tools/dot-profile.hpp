// Change only matrix products, keeping the independent reference's routing,
// pointwise operations, causal updates and vocabulary selection intact.
#include "ggml-cpu.h"
#include "ggml-quants.h"

enum class Arithmetic { roundtrip, encoded };
static Arithmetic arithmetic;

static V product(const Weight& w,const float* x,size_t slice=0){
    const auto type=static_cast<ggml_type>(w.type);
    const auto* cpu=ggml_get_type_traits_cpu(type);
    const auto dot=cpu->vec_dot_type;
    const size_t n=w.shape.at(0),rows=w.shape.size()>1?w.shape[1]:1;
    const auto stride=ggml_row_size(type,n);
    assert(rows*stride && slice<w.bytes/(rows*stride));
    vector<unsigned char> data(ggml_row_size(dot,n)),raw(stride*rows);
    if(dot==GGML_TYPE_F32)memcpy(data.data(),x,n*sizeof(float));
    else{
        const auto encode=ggml_get_type_traits_cpu(dot)->from_float;
        assert(encode);
        encode(x,data.data(),n);
    }
    ifstream in(w.file,ios::binary);
    in.seekg(w.start+slice*raw.size());
    in.read(reinterpret_cast<char*>(raw.data()),raw.size());
    assert(in);
    V out(rows);
    if(arithmetic==Arithmetic::encoded){
        assert(cpu->vec_dot);
        for(size_t i=0;i<rows;i++)
            cpu->vec_dot(n,&out[i],0,raw.data()+i*stride,0,data.data(),0,1);
    }else{
        auto decode=[&](ggml_type format,const unsigned char* src,V& dst){
            if(format==GGML_TYPE_F32)memcpy(dst.data(),src,n*sizeof(float));
            else if(format==GGML_TYPE_Q8_K)
                dequantize_row_q8_K(reinterpret_cast<const block_q8_K*>(src),dst.data(),n);
            else{
                const auto fn=ggml_get_type_traits(format)->to_float;
                assert(fn);
                fn(src,dst.data(),n);
            }
        };
        V row(n),rounded(n);
        decode(dot,data.data(),rounded);
        for(size_t i=0;i<rows;i++){
            decode(type,raw.data()+i*stride,row);
            out[i]=inner_product(row.begin(),row.end(),rounded.begin(),0.f);
        }
    }
    return out;
}

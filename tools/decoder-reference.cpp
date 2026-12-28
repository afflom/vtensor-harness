// Independent conformance oracle. Reads the original weight encodings via
// GGML or BF16 bit expansion. No Prism graph, kernel, selection or state
// result is passed to this program. Disable floating-point contraction.
#include "ggml.h"
#include <algorithm>
#include <bit>
#include <cassert>
#include <cmath>
#include <cstring>
#include <fstream>
#include <map>
#include <numeric>
#include <sstream>
#include <iomanip>
#include <iostream>
#include <set>
#include <string>
#include <vector>

using namespace std;
using V = vector<float>;
using I = vector<uint32_t>;
struct Weight { int type; size_t bytes; vector<size_t> shape; string file; size_t start=0; };
map<string,Weight> weights;
map<string,double> cfg;
int pos;
int stage=-1;
const set<string> saved={"streams","indices","residual","history","memory","visible","selection",
    "hc_ffn.residual","state.key","state.value","output","token"};

template<class T> const vector<T>& save(const string& name,const vector<T>& x) {
    if(stage>=0&&!saved.count(name))return x;
    auto label=stage>=0?to_string(stage)+".":"";
    ofstream out("reference/"+to_string(pos)+"."+label+name,ios::binary);
    assert(out);
    out.write(reinterpret_cast<const char*>(x.data()),x.size()*sizeof(T));
    assert(out);
    return x;
}
V load(const string& name,size_t n) {
    V x(n);
    ifstream in(name,ios::binary);
    in.read(reinterpret_cast<char*>(x.data()),n*sizeof(float));
    assert(in);
    return x;
}
V coeff(const string& name,size_t index=0,bool table=false) {
    auto &w=weights.at(name);
    size_t slices=table||w.shape.size()==3?w.shape.back():1;
    assert(index<slices&&w.bytes%slices==0);
    size_t len=w.bytes/slices,n=accumulate(w.shape.begin(),w.shape.end(),size_t{1},multiplies<size_t>())/slices;
    ifstream in(w.file.empty()?name:w.file,ios::binary);
    vector<unsigned char> raw(len);
    in.seekg(w.start+index*len);
    in.read(reinterpret_cast<char*>(raw.data()),len);
    assert(in);
    V result(n);
    if(w.type==GGML_TYPE_F32) {
        assert(n*sizeof(float)==len);
        memcpy(result.data(),raw.data(),len);
    } else if(w.type==-1) {
        assert(len==n*2);
        for(size_t i=0;i<n;i++)
            result[i]=bit_cast<float>((uint32_t(raw[i*2])<<16)|(uint32_t(raw[i*2+1])<<24));
    } else {
        auto type=static_cast<ggml_type>(w.type);
        assert(ggml_row_size(type,n)==len);
        const auto *traits=ggml_get_type_traits(type);
        assert(traits&&traits->to_float);
        traits->to_float(raw.data(),result.data(),n);
    }
    return result;
}
V matrix(const string& name,const V& x,const I& ids={}) {
    string path=name+".weight";
    const auto& dims=weights.at(path).shape;
    size_t n=dims[0],rows=dims.size()>1?dims[1]:1;
    const size_t count=ids.empty()?1:ids.size();
    assert(x.size()==n||x.size()==n*count);
    V result(rows*count);
    for(size_t e=0;e<count;e++) {
        auto w=coeff(path,ids.empty()?0:ids[e]);
        auto base=x.begin()+(x.size()==n?0:e*n);
        for(size_t i=0;i<rows;i++){
            const auto a=w.begin()+i*n;
            result[e*rows+i]=inner_product(a,a+n,base,0.f);
        }
    }
    return save(name,result);
}
#include "attention-reference.hpp"

struct Hyper {
    string p;
    V x,mixed,inject;
    size_t hc=cfg.at("streams"),width=cfg.at("h");
    Hyper(string name,const V&residual):p("hc_"+name),x(residual){
        auto a=save(p+".normalized",norm(x,width,cfg.at("epsilon")));
        save(p+".flat",a);
        a=save(p+".scaled",mul(a,coeff(p+"_norm.weight")));
        auto joined=save(p+".mean",scale(matrix(p+"_down_inject",a),1.f/hc));
        auto low=save(p+".low",split(joined,0,joined.size()-hc));
        inject=save(p+".inject",split(joined,low.size(),hc));
        auto act=save(p+".silu",mul(low,save(p+".sigmoid",sig(low))));
        auto gate=save(p+".gate",sig(matrix(p+"_up",act)));
        auto product=save(p+".product",mul(a,gate));
        save(p+".gated",product);
        mixed.resize(width);
        for(size_t i=0;i<product.size();i++)mixed[i%width]+=product[i];
        save(p+".sum",mixed);
        mixed=save(p+".mixed",scale(mixed,1.f/hc));
    }
    V scatter(const V& y){
        V gain=save(p+".gain",scale(save(p+".scatter",sig(inject)),2.f));
        V out(x.size());
        for(size_t j=0;j<hc;j++)for(size_t i=0;i<width;i++)out[j*width+i]=y[i]*gain[j];
        return save(p+".residual",add(x,save(p+".out",out)));
    }
};

struct Recurrent {
    size_t d=cfg.at("d"),heads=cfg.at("heads"),groups=cfg.at("groups"),inner=d*heads;
    size_t channels=2*d*groups+inner,window=cfg.at("kernel");
    V matrixState=V(inner*d),history=V((window-1)*channels);
    V recurrent(const V& x){
        auto pair=matrix("attn_qkv_gate",x);
        auto raw=save("qkv",split(pair,0,channels));
        auto z=save("z",split(pair,channels,inner));
        auto ba=matrix("ssm_beta_alpha",x);
        auto beta=save("beta",sig(save("beta.raw",split(ba,0,heads))));
        auto alpha=save("alpha",add(save("alpha.raw",split(ba,heads,heads)),coeff("ssm_dt.bias")));
        for(float& a:alpha)a=log1p(exp(double(a)));
        auto decay=save("decay",mul(save("dt",alpha),coeff("ssm_a")));
        history.insert(history.end(),raw.begin(),raw.end());
        auto w=coeff("ssm_conv1d.weight");
        V conv(channels);
        for(size_t j=0;j<window;j++)for(size_t i=0;i<channels;i++)
            conv[i]+=w[i*window+j]*history[j*channels+i];
        history.erase(history.begin(),history.begin()+channels);
        save("history",history);save("conv",conv);
        auto c=save("conv.silu",mul(conv,save("conv.sigmoid",sig(conv))));
        auto unit=[&](string name,size_t offset){
            return save(name+".unit",norm(save(name,split(c,offset,d*groups)),d,cfg.at("epsilon"),true));
        };
        auto q=unit("q",0),k=unit("k",d*groups);
        auto v=save("v",split(c,d*groups*2,inner));
        V out(inner);
        for(size_t h=0;h<heads;h++){
            const float gain=exp(double(decay[h]));
            auto key=k.begin()+(h%groups)*d;
            auto query=q.begin()+(h%groups)*d;
            for(size_t r=h*d;r<(h+1)*d;r++){
                auto row=matrixState.begin()+r*d;
                for(size_t j=0;j<d;j++)row[j]*=gain;
                float err=(v[r]-inner_product(row,row+d,key,0.f))*beta[h];
                for(size_t j=0;j<d;j++)row[j]+=err*key[j];
                out[r]=inner_product(row,row+d,query,0.f)*float(1./sqrt(double(d)));
            }
        }
        save("memory",matrixState);save("readout",out);
        out=norm(out,d,cfg.at("epsilon"));
        V scales=coeff("ssm_norm.weight");
        for(size_t j=0;j<inner;j++)out[j]*=scales[j%d];
        save("normalized",out);
        V gate=save("z.sigmoid",sig(z));
        out=save("gated",mul(gate,out));
        return matrix("ssm_out",save("merged",out));
    }
    V run(const V& input){
        Hyper a("attn",input);
        return feed(a.scatter(recurrent(a.mixed)));
    }
    static V feed(const V& residual){
        Hyper f("ffn",residual);
        auto x=f.mixed;
        auto scores=save("probabilities",softmax(matrix("ffn_gate_inp",x)));
        I ids(scores.size());iota(ids.begin(),ids.end(),0);
        stable_sort(ids.begin(),ids.end(),[&](auto i,auto j){return scores[i]>scores[j];});
        ids.resize(cfg.at("slot"));save("selection",ids);
        V weights;
        for(auto id:ids)weights.push_back(scores[id]);
        float total=accumulate(weights.begin(),weights.end(),0.f);
        for(auto &v:weights)v/=total;
        save("routing",weights);
        auto selected=mlp(x,"ffn_gate_exps","ffn_up_exps","ffn_down_exps",ids);
        V mix(x.size());
        for(size_t i=0;i<selected.size();i++)mix[i%x.size()]+=selected[i]*weights[i/x.size()];
        save("mixture",mix);
        auto shared=mlp(x,"ffn_gate_shexp","ffn_up_shexp","ffn_down_shexp");
        V gate=coeff("ffn_gate_inp_shexp.weight");
        V s={inner_product(x.begin(),x.end(),gate.begin(),0.f)};
        auto gain=save("shared.sigmoid",sig(save("shared.gate",s)));
        auto extra=save("shared",mul(shared,gain));
        return f.scatter(save("combined",add(mix,extra)));
    }
};

#include "trunk-reference.hpp"

int main(int argc,char**argv){
    assert(argc==3);
    auto *ctx=ggml_init({ggml_tensor_overhead(),nullptr,true});
    assert(ctx);
    if(string(argv[1])=="trunk"){
        run_trunk(stoul(argv[2]));
        ggml_free(ctx);return 0;
    }
    ifstream fields("settings.txt"),tensors("weights.txt");
    string name,line;
    double value;
    while(fields>>name>>value)cfg[name]=value;
    while(getline(tensors,line)){
        istringstream stream(line);
        Weight w;
        stream>>name>>w.type>>w.bytes;
        size_t n;
        while(stream>>n)w.shape.push_back(n);
        weights.emplace(name,w);
    }
    auto run=[&](auto layer,size_t size){
        for(pos=0;pos<stoi(argv[2]);pos++)layer.run(load(to_string(pos)+".input",size));
    };
    if(string(argv[1])=="qwen")run(Recurrent{},cfg.at("wide"));
    else {assert(string(argv[1])=="muse");run(Attention{},cfg.at("h"));}
    ggml_free(ctx);
}

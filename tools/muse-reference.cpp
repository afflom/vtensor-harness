// Independent ordered BF16 trajectory. No Prism activations, selections,
// decoded coefficients, or predictions enter this reference.
#include <algorithm>
#include <bit>
#include <cassert>
#include <cmath>
#include <cstring>
#include <cstdint>
#include <fstream>
#include <unistd.h>
#include <iostream>
#include <map>
#include <numeric>
#include <string>
#include <vector>
#include <zstd.h>
using namespace std;
using V=vector<float>;
using I=vector<uint32_t>;

struct Frame {size_t start,offset,bytes,size;};
struct Shard {
    int fd;
    void fill(char* out,size_t n,size_t offset)const{
        while(n){
            const auto length=pread(fd,out,n,offset);
            assert(length>0);
            offset+=length;
            out+=length;
            n-=length;
        }
    }
    vector<Frame> frames;
    const Frame* current=nullptr;
    vector<char> encoded,decoded;

    void read(size_t at,char* out,size_t n){
        if(frames.empty()){
            fill(out,n,at);
            return;
        }
        auto it=upper_bound(frames.begin(),frames.end(),at,[](size_t p,const Frame& f){
            return p<f.start;
        });
        assert(it!=frames.begin());
        --it;
        while(n){
            assert(it!=frames.end()&&at>=it->start&&at-it->start<it->bytes);
            if(current!=&*it){
                encoded.resize(it->size);
                decoded.resize(it->bytes);
                fill(encoded.data(),encoded.size(),it->offset);
                const auto length=ZSTD_decompress(decoded.data(),decoded.size(),encoded.data(),encoded.size());
                assert(!ZSTD_isError(length)&&length==decoded.size());
                current=&*it;
            }
            const auto skip=at-it->start;
            const auto take=min(n,it->bytes-skip);
            memcpy(out,decoded.data()+skip,take);
            out+=take;at+=take;n-=take;++it;
        }
    }
};
struct Parameter {string source;size_t offset,columns,rows;};
static map<string,Shard> files;
static map<string,Parameter> archive;
static map<string,double> cfg;
static string prefix;
static unsigned pos,stage;

template<class T> const vector<T>& save(const string& name,const vector<T>& data){
    ofstream out("reference/"+to_string(pos)+"."+to_string(stage)+"."+name,ios::binary);
    out.write(reinterpret_cast<const char*>(data.data()),data.size()*sizeof(T));
    assert(out);
    return data;
}
static float expand(uint16_t value){
    static_assert(endian::native==endian::little);
    return bit_cast<float>(uint32_t(value)<<16);
}
static V coeff(const string& name,size_t row=0){
    const auto& w=archive.at(prefix+name);
    assert(row<w.rows);
    vector<uint16_t> raw(w.columns);
    files.at(w.source).read(w.offset+row*w.columns*sizeof(uint16_t),
        reinterpret_cast<char*>(raw.data()),raw.size()*sizeof(uint16_t));
    V result(w.columns);
    transform(raw.begin(),raw.end(),result.begin(),expand);
    return result;
}
static V matrix(const string& name,const V& x,const I& ids={}){
    const auto& w=archive.at(prefix+name+".weight");
    assert(ids.empty()&&w.columns==x.size());
    auto& file=files.at(w.source);
    V result(w.rows);
    vector<uint16_t> row(w.columns);
    for(size_t i=0;i<w.rows;i++){
        file.read(w.offset+i*row.size()*sizeof(uint16_t),reinterpret_cast<char*>(row.data()),
                  row.size()*sizeof(uint16_t));
        float sum=0;
        for(size_t j=0;j<w.columns;j++)sum+=expand(row[j])*x[j];
        result[i]=sum;
    }
    return save(name,result);
}
#include "attention-reference.hpp"

int main(){
    ifstream sources("sources.txt"),params("parameters.txt"),settings("settings.txt"),prompt("prompt.txt");
    string id,name;
    int fd;
    size_t count;
    while(sources>>id>>fd>>count){
        auto& shard=files[id];
        shard.fd=fd;
        shard.frames.resize(count);
        for(auto& f:shard.frames){
            sources>>f.start>>f.offset>>f.bytes>>f.size;
            assert(sources);
        }
    }
    Parameter w;
    while(params>>name>>w.source>>w.offset>>w.columns>>w.rows)
        assert(archive.emplace(name,w).second);
    double value;
    while(settings>>name>>value)cfg[name]=value;
    vector<Attention> states(cfg.at("layers"));
    size_t positions;
    uint32_t token{};
    prompt>>positions;
    assert(prompt&&positions);
    const string base="model.language_model.";
    for(pos=0;pos<positions;pos++){
        uint32_t input;
        if(prompt>>input)token=input;
        else assert(pos);
        stage=0;
        prefix=base;
        auto embedding=save("embedding",coeff("embed_tokens.weight",token));
        V hidden=save("embedding.normalized",norm(embedding,embedding.size(),cfg.at("epsilon")));
        for(size_t i=0;i<states.size();i++){
            ++stage;
            prefix=base+"layers."+to_string(i)+".";
            cfg["theta"]=cfg.at("theta"+to_string(i));
            const auto window=cfg.at("window"+to_string(i));
            if(window)cfg["window"]=window;
            else cfg.erase("window");
            hidden=states[i].run(hidden);
        }
        ++stage;
        prefix="";
        auto final_weight=coeff(base+"norm.weight");
        for(auto& v:final_weight)v+=1.f;
        hidden=save("final.norm",mul(norm(hidden,hidden.size(),cfg.at("epsilon")),final_weight));
        V scores=matrix("lm_head",hidden);
        scores=save("scaled",scale(scores,cfg.at("multiplier")));
        const float cap=cfg.at("cap");
        for(auto& s:scores)s/=cap;
        save("softcap",scores);
        for(auto& s:scores)s=tanh(double(s));
        save("bounded",scores);
        scores=save("logits",scale(scores,cap));
        token=max_element(scores.begin(),scores.end())-scores.begin();
        ++stage;
        save("token",I{token});
        cerr<<"reference "<<pos<<" predicts "<<token<<endl;
    }
}

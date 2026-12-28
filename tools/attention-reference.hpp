// Shared by the isolated layer and the independent BF16 trajectory.
V add(const V&a,const V&b){
    assert(a.size()==b.size());
    V r(a);
    for(size_t i=0;i<r.size();i++)r[i]+=b[i];
    return r;
}
V mul(const V&a,const V&b){
    assert(a.size()==b.size()||b.size()==1);
    V r(a);
    for(size_t i=0;i<r.size();i++)r[i]*=b[b.size()==1?0:i];
    return r;
}
V scale(V a,float b){for(auto &v:a)v*=b;return a;}
V sig(V a){for(auto&v:a)v=1.0/(1.0+exp(-double(v)));return a;}
V split(const V&x,size_t from,size_t n){
    assert(from+n<=x.size());
    return V(x.begin()+from,x.begin()+from+n);
}
V norm(V x,size_t width,double eps,bool l2=false){
    assert(x.size()%width==0);
    for(size_t i=0;i<x.size();i+=width){
        float sq=0;
        for(size_t j=i;j<i+width;j++)sq+=x[j]*x[j];
        float inv=1.0/sqrt(double(float(double(l2?sq:sq/float(width))+eps)));
        for(size_t j=i;j<i+width;j++)x[j]*=inv;
    }
    return x;
}
V softmax(V x){
    float maxv=*max_element(x.begin(),x.end()),s=0;
    for(float& v:x){v=exp(double(v-maxv));s+=v;}
    for(float& v:x)v/=s;
    return x;
}
V mlp(const V&x,string gate,string up,string down,const I& ids={}){
    V g=matrix(gate,x,ids);
    V a=save(gate+".silu",mul(g,save(gate+".sigmoid",sig(g))));
    return matrix(down,save(up+".gated",mul(a,matrix(up,x,ids))),ids);
}

struct Attention {
    vector<V> keys,values;
    size_t d=cfg.at("d"),heads=cfg.at("heads"),groups=cfg.at("groups");
    V centered(string name,V x,bool post=false){
        V weights=coeff(name+".weight");
        for(float&v:weights)v+=1.f;
        return save(name,mul(norm(x,weights.size(),cfg.at(post?"postEpsilon":"epsilon")),weights));
    }
    V rotate(string name,const V& input){
        const V projected=matrix("self_attn."+name+"_proj",input);
        V x=save(name+".rms",norm(save(name+".heads",projected),d,cfg.at("epsilon")));
        if(name=="q")x=save("q.scaled",scale(x,cfg.at("queryScale")));
        const double theta=cfg.at("theta");
        if(theta)for(size_t i=0;i<x.size();i+=d){
            for(size_t j=0;j<d/2;j++){
                const float angle=pos*float(pow(theta,-2.0*j/d));
                const float c=cos(double(angle)),s=sin(double(angle));
                const float a=x[i+j],b=x[i+j+d/2];
                x[i+j]=a*c-b*s;
                x[i+j+d/2]=b*c+a*s;
            }
        }
        return save(name+".rotary",x);
    }
    V run(const V& hidden){
        V x=centered("input_layernorm",hidden);
        V q=rotate("q",x);
        keys.push_back(rotate("k",x));
        values.push_back(matrix("self_attn.v_proj",x));
        save("state.key",keys.back());save("state.value",values.back());
        size_t count=keys.size();
        if(cfg.count("window"))count=min(count,size_t(cfg.at("window")));
        V scores,probabilities,a(q.size(),0);
        for(size_t h=0;h<heads;h++){
            size_t group=h/(heads/groups);
            V score(count);
            for(size_t i=0;i<count;i++){
                const V& k=keys[keys.size()-count+i];
                float acc=0;
                for(size_t j=0;j<d;j++)acc+=q[h*d+j]*k[group*d+j];
                score[i]=acc*float(1.0/sqrt(double(d)));
            }
            scores.insert(scores.end(),score.begin(),score.end());
            auto prob=softmax(score);
            probabilities.insert(probabilities.end(),prob.begin(),prob.end());
            for(size_t i=0;i<count;i++){
                const V& v=values[values.size()-count+i];
                for(size_t j=0;j<d;j++)a[h*d+j]+=prob[i]*v[group*d+j];
            }
        }
        save("logits",scores);save("probabilities",probabilities);
        save("attention",a);save("merged",a);
        V gate=save("attn.sigmoid",sig(matrix("self_attn.gate_proj",x)));
        V out=matrix("self_attn.o_proj",save("attn.gated",mul(a,gate)));
        V residual=save("attention.residual",add(hidden,centered("post_attention_layernorm",out,true)));
        V ff=mlp(centered("pre_feedforward_layernorm",residual),"mlp.gate_proj","mlp.up_proj","mlp.down_proj");
        return save("hidden",add(residual,centered("post_feedforward_layernorm",ff,true)));
    }
};

// Coefficient-space reference for token-ID input and ordered autoregression.
// This evaluator receives raw GGUF extents and dimensions, never Prism
// instructions, selected routes, intermediate values or predictions.
using Table=map<string,Weight>;
static void transform(V &x,size_t p,size_t width){
    size_t r=cfg.at("rotary");
    for(size_t j=0;j<r/2;j++){
        float angle=float(p)*float(pow(cfg.at("theta"),-2.*j/r));
        float c=cos(double(angle)),s=sin(double(angle));
        for(size_t i=j;i<x.size();i+=width){
            float a=x[i],b=x[i+r/2];
            x[i]=a*c-b*s;
            x[i+r/2]=a*s+b*c;
        }
    }
}
static V scaled_norm(V x,size_t d,string name){
    x=norm(x,d,cfg.at("epsilon"));
    auto w=coeff(name+".weight");
    for(size_t i=0;i<x.size();i++)x[i]*=w[i%w.size()];
    return x;
}
struct Sparse {
    vector<V> keys,values,raw,pooled;
    size_t d=cfg.at("att_d"),heads=cfg.at("att_heads"),groups=cfg.at("att_groups");
    I select(const V&x,size_t group){
        I ids;
        if(group){
            size_t dim=cfg.at("idx"),count=cfg.at("idxHeads");
            raw.push_back(matrix("indexer.k_proj",x));
            if(raw.size()==group){
                V mean(dim);
                for(const auto&v:raw)for(size_t j=0;j<dim;j++)mean[j]+=v[j];
                V key=scaled_norm(scale(mean,1.f/group),dim,"indexer.k_norm");
                transform(key,pos+1-group,dim);
                pooled.push_back(key);raw.clear();
            }
            V query=scaled_norm(matrix("indexer.q_proj",x),dim,"indexer.q_norm");
            transform(query,pos,dim);
            V scores(pooled.size());
            for(size_t i=0;i<pooled.size();i++)for(size_t h=0;h<count;h++){
                float score=inner_product(pooled[i].begin(),pooled[i].end(),query.begin()+dim*h,0.f);
                scores[i]+=max(0.f,score)*float(1./sqrt(double(dim)));
            }
            I order(pooled.size());iota(order.begin(),order.end(),0);
            stable_sort(order.begin(),order.end(),[&](auto a,auto b){return scores[a]>scores[b];});
            order.resize(min(order.size(),size_t(cfg.at("top"))/group));
            sort(order.begin(),order.end());
            for(auto block:order)for(size_t j=0;j<group;j++)ids.push_back(block*group+j);
            for(size_t j=pooled.size()*group;j<keys.size();j++)ids.push_back(j);
            save("visible",ids);
        }else{ids.resize(keys.size());iota(ids.begin(),ids.end(),0);}
        return ids;
    }
    V run(const V&hidden,size_t group){
        Hyper a("attn",hidden);
        const V& x=a.mixed;
        V pair=matrix("attn_q",x),query(heads*d),gate(heads*d);
        for(size_t h=0;h<heads;h++){
            copy_n(pair.begin()+h*d*2,d,query.begin()+h*d);
            copy_n(pair.begin()+h*d*2+d,d,gate.begin()+h*d);
        }
        query=scaled_norm(query,d,"attn_q_norm");
        V key=scaled_norm(matrix("attn_k",x),d,"attn_k_norm");
        transform(key,pos,d);transform(query,pos,d);
        keys.push_back(save("state.key",key));
        values.push_back(save("state.value",matrix("attn_v",x)));
        I ids=select(x,group);
        V y(query.size());
        for(size_t h=0;h<heads;h++){
            V scores;
            auto q=query.begin()+h*d;
            size_t offset=(h*groups/heads)*d;
            for(auto t:ids)scores.push_back(inner_product(q,q+d,keys[t].begin()+offset,0.f)*float(1./sqrt(double(d))));
            auto prob=softmax(scores);
            for(size_t i=0;i<ids.size();i++)for(size_t j=0;j<d;j++)
                y[h*d+j]+=values[ids[i]][offset+j]*prob[i];
        }
        return Recurrent::feed(a.scatter(matrix("attn_output",mul(y,sig(gate)))));
    }
};
struct Condition {
    vector<V> rows;
    V run(const V& hidden,const I& tokens){
        size_t h=cfg.at("h"),wide=hidden.size(),length=cfg.at("ngram"),per=cfg.at("perOrder");
        uint32_t eos=cfg.at("eos");
        I indices;
        V embedding;
        for(size_t n=2;n<=length;n++){
            uint64_t hash=0;
            bool cut=false;
            for(size_t j=0;j<n;j++){
                auto t=j<tokens.size()?tokens[tokens.size()-1-j]:eos;
                cut=cut||(j>0&&t==eos);
                hash^=uint64_t(cut?eos:t)*uint64_t(cfg.at("multiplier"+to_string(j)));
            }
            for(size_t g=0;g<per;g++){
                string s=to_string((n-2)*per+g);
                auto id=hash%uint64_t(cfg.at("buckets"+s))+uint64_t(cfg.at("offsets"+s));
                indices.push_back(id);
                auto part=coeff("per_layer_token_embd.weight",id,true);
                embedding.insert(embedding.end(),part.begin(),part.end());
            }
        }
        save("indices",indices);
        V k=scaled_norm(matrix("ple_key",embedding),h,"ple_norm_key");
        V q=scaled_norm(hidden,h,"ple_norm_query");
        V v=matrix("ple_value",embedding),y(wide);
        for(size_t i=0;i<wide;i+=h){
            float s=inner_product(k.begin()+i,k.begin()+i+h,q.begin()+i,0.f)*float(1./sqrt(double(h)));
            float signed_root=((s>0)-(s<0))*sqrt(max(abs(s),1.e-6f));
            float beta=1./(1.+exp(-double(signed_root)));
            for(size_t j=0;j<h;j++)y[i+j]=v[j]*beta;
        }
        rows.push_back(scaled_norm(y,h,"ple_norm_conv"));
        V w=coeff("ple_conv1d.weight"),out(wide);
        size_t taps=cfg.at("ple_kernel");
        for(size_t j=0;j<taps;j++){
            size_t lag=(taps-1-j)*length;
            if(lag<rows.size())for(size_t i=0;i<wide;i++)
                out[i]+=rows[rows.size()-1-lag][i]*w[i*taps+j];
        }
        return save("residual",add(hidden,add(y,mul(out,sig(out)))));
    }
};

static V vocabulary(const V& hidden){
    size_t h=cfg.at("h"),hc=cfg.at("streams");
    auto scaled=scaled_norm(hidden,h,"output_hc_norm");
    auto a=scale(matrix("output_hc_down",scaled),1.f/hc);
    auto gate=sig(matrix("output_hc_up",mul(a,sig(a))));
    V mixed(h);
    for(size_t i=0;i<hidden.size();i++)mixed[i%h]+=gate[i]*scaled[i];
    mixed=scale(mixed,1.f/hc);
    const auto &w=weights.at("output.weight");
    const auto codec=static_cast<ggml_type>(w.type);
    const auto trait=ggml_get_type_traits(codec);
    vector<unsigned char> raw(ggml_row_size(codec,h));
    V row(h),out(w.shape.at(1));
    ifstream file(w.file,ios::binary);
    file.seekg(w.start);
    for(float& value:out){
        file.read(reinterpret_cast<char*>(raw.data()),raw.size());
        assert(file&&trait->to_float);
        trait->to_float(raw.data(),row.data(),h);
        value=inner_product(mixed.begin(),mixed.end(),row.begin(),0.f);
    }
    return save("output",out);
}
void run_trunk(size_t positions){
    ifstream settings("settings.txt"),storage("weights.txt"),prompt("prompt.txt");
    string name,line;double value;
    while(settings>>name>>value)cfg[name]=value;
    Table inventory;
    while(getline(storage,line)){
        istringstream fields(line);
        Weight w;
        fields>>name>>quoted(w.file)>>w.start>>w.type>>w.bytes;
        size_t n;
        while(fields>>n)w.shape.push_back(n);
        inventory.emplace(name,w);
    }
    auto use=[&](const string& prefix){
        weights.clear();
        for(const auto&[k,w]:inventory)if(k.starts_with(prefix))
            weights.emplace(k.substr(prefix.size()),w);
    };
    map<size_t,Recurrent> recurrent;
    map<size_t,Sparse> sparse;
    map<size_t,Condition> auxiliary;
    size_t layers=cfg.at("layers")-cfg.at("predictions");
    size_t hc=cfg.at("streams");
    I tokens;
    uint32_t prediction=0;
    for(pos=0;pos<int(positions);pos++){
        stage=0;
        uint32_t token;
        if(!(prompt>>token)){assert(pos>0);token=prediction;}
        tokens.push_back(token);
        use("");
        V row=coeff("token_embd.weight",token,true),hidden;
        for(size_t i=0;i<hc;i++)hidden.insert(hidden.end(),row.begin(),row.end());
        save("streams",hidden);
        for(size_t i=0;i<layers;i++){
            string number=to_string(i);
            use("blk."+number+".");
            if(weights.count("ple_key.weight")){
                ++stage;
                weights.emplace("per_layer_token_embd.weight",inventory.at("per_layer_token_embd.weight"));
                hidden=auxiliary[i].run(hidden,tokens);
            }
            ++stage;
            if(weights.count("ssm_a"))hidden=recurrent[i].run(hidden);
            else hidden=sparse[i].run(hidden,cfg.at("pool"+number));
        }
        ++stage;
        use("");
        V output=vocabulary(hidden);
        prediction=max_element(output.begin(),output.end())-output.begin();
        ++stage;
        save("token",I{prediction});
        cerr<<"reference position "<<pos<<" selected "<<prediction<<endl;
    }
}

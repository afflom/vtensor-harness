// Independent projection through the actual packaged device. The graph
// supplies the selected operand, never a precomputed activation or result.
static V product(const Weight& w,const float* x,size_t slice=0){
    const auto type=static_cast<ggml_type>(w.type);
    const size_t n=w.shape.at(0),rows=w.shape.size()>1?w.shape[1]:1;
    const size_t bytes=ggml_row_size(type,n)*rows;
    assert(bytes && slice<w.bytes/bytes);
    Activation a(2);
    auto *weight=ggml_new_tensor_2d(a.ctx,type,n,rows);
    V input(x,x+n);
    auto *target=ggml_mul_mat(a.ctx,weight,a.row(input,n));
    auto *graph=ggml_new_graph(a.ctx);
    ggml_build_forward_expand(graph,target);
    static NativeDevice host;
    assert(ggml_backend_supports_op(host.device,target));
    auto buffer=ggml_backend_alloc_ctx_tensors(a.ctx,host.device);
    assert(buffer&&ggml_backend_buffer_is_host(buffer)&&ggml_nbytes(weight)==bytes);
    ifstream in(w.file,ios::binary);
    in.seekg(w.start+slice*bytes);
    in.read(static_cast<char*>(weight->data),bytes);
    assert(in);
    ggml_backend_tensor_set(target->src[1],x,0,n*sizeof(float));
    assert(ggml_backend_graph_compute(host.device,graph)==GGML_STATUS_SUCCESS);
    V output(rows);
    ggml_backend_tensor_get(target,output.data(),0,rows*sizeof(float));
    ggml_backend_buffer_free(buffer);
    return output;
}

"""Lower each GGUF operand to a coefficient address in traversal order."""
from pathlib import Path
import hashlib, json, os, sys
from contextlib import ExitStack
from functools import lru_cache

base=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(base))
from index import manifest, files, PAGE, out
from inputs import validate

plan=out/'system'

def link_adapters():
    import subprocess
    # Split the pinned provider into its numerical contract and optional block API.
    # Preserve the SDK's implementation of activation, compute and settlement.
    for filename, adapter in [('provider.rs','numerical-host.patch'), ('ops.rs','capture.patch')]:
        vendor = out/'products'/filename
        with (base/'system'/adapter).open('rb') as changes:
            linked = subprocess.run(['patch','-s','--batch','--forward','--fuzz=0','-o','-',vendor],
                stdin=changes, stdout=subprocess.PIPE, check=True)
        target = plan/filename
        if not target.exists() or target.read_bytes() != linked.stdout:
            target.write_bytes(linked.stdout)


EXPERT_ROLES=('gate','up','down')

def layout():
    g=json.loads((out/'operands.json').read_text())
    p=g['parameters']
    sources=[s['sha256'] for s in manifest['shards']]
    tensors={w['name']:w for w in g['operands']}
    if len(tensors)!=len(g['operands']): raise ValueError('duplicate operand')
    # Confirm all names, quantizers and source coordinate ranges against
    # the pinned GGUF lowering before interpreting the physical bindings.
    catalog=(out/'catalog.rs').read_text()
    for name,w in tensors.items():
        n,m,c=(w['shape']+[1,1])[:3]
        rec='("%s",Weight{disk:%d,off:%d,len:%d,fmt:%d,n:%d,rows:%d,count:%d}),'%(name,sources.index(w['source']),w['offset'],w['bytes'],w['format'],n,m,c)
        if rec not in catalog:raise ValueError(name)
    if catalog.count('Weight{')!=len(tensors):raise ValueError('missing operand')
    regions=[]
    links={}
    cursor=0
    def emit(w,offset,length):
        nonlocal cursor
        regions.append((cursor,sources.index(w['source']),w['offset']+offset,length))
        cursor+=length
    def bind(name,offset,pitch):
        w=tensors[name]
        n,m,c=(w['shape']+[1,1])[:3]
        if name in links or w['bytes']%(m*c):raise ValueError(name)
        links[name]=[offset,w['bytes'],w['format'],n,m,c,pitch]
    def tensor(name):
        w=tensors[name]
        bind(name,cursor,0)
        emit(w,0,w['bytes'])
    def layer(i):
        prefix=f'blk.{i}.'
        local=[n for n in tensors if n.startswith(prefix)]
        def group(names):
            for name in names.split():
                key=prefix+name
                if key not in tensors:key+='.weight'
                if key in tensors:tensor(key)
        group('ple_key ple_norm_key ple_norm_query ple_value ple_norm_conv ple_conv1d')
        group('hc_attn_norm hc_attn_down_inject hc_attn_up')
        group('attn_qkv_gate ssm_beta_alpha ssm_dt.bias ssm_a ssm_conv1d ssm_norm ssm_out')
        group('attn_q attn_q_norm attn_k attn_k_norm attn_v indexer.k_proj indexer.k_norm indexer.q_proj indexer.q_norm attn_output')
        group('hc_ffn_norm hc_ffn_down_inject hc_ffn_up ffn_gate_inp')
        # One selected address resolves the gate, up and down spans in order.
        names=[prefix+'ffn_'+role+'_exps.weight' for role in EXPERT_ROLES]
        widths=[]
        for key in names:
            w=tensors[key]
            if w['shape'][2]!=p['expert'] or w['bytes']%p['expert']:raise ValueError(key)
            widths.append(w['bytes']//p['expert'])
        for j,key in enumerate(names):bind(key,cursor+sum(widths[:j]),sum(widths))
        for e in range(p['expert']):
            for key,width in zip(names,widths):emit(tensors[key],e*width,width)
        group('ffn_gate_inp_shexp ffn_gate_shexp ffn_up_shexp ffn_down_shexp')
        for n in sorted(set(local)-links.keys()):
            if i<p['layers']-p['predictions']:raise ValueError('unbound trunk '+n)
            tensor(n)
    tensor('token_embd.weight')
    tensor('per_layer_token_embd.weight')
    for i in range(p['layers']-p['predictions']):layer(i)
    for role in ['output_hc_norm','output_hc_down','output_hc_up','output']:tensor(role+'.weight')
    for i in range(p['layers']-p['predictions'],p['layers']):layer(i)
    if set(links)!=set(tensors) or cursor!=sum(w['bytes'] for w in tensors.values()):
        raise ValueError('incomplete coverage')
    return dict(sources=sources,bytes=cursor,page=PAGE,regions=regions,bindings=links)

def compile_pages():
    validate()
    plan.mkdir(exist_ok=True)
    graph=layout()
    from audit import audit
    audit(graph,json.loads((out/"operands.json").read_text())["operands"])
    (plan/'graph.json').write_text(json.dumps(graph,separators=(',',':')))
    with ExitStack() as stack:
        segments=[]
        for f,s in zip(files(),manifest['shards'],strict=True):
            if f.stat().st_size!=s['bytes']:raise ValueError('segment size')
            segments.append(stack.enter_context(f.open('rb')))
        directories=[(out/f'{i}.pages').read_bytes() for i in range(len(segments))]
        @lru_cache(maxsize=len(segments)+len(EXPERT_ROLES))
        def checked(d,j):
            b=os.pread(segments[d].fileno(),PAGE,j*PAGE)
            if hashlib.sha256(b).digest()!=directories[d][j*32:j*32+32]:raise ValueError((d,j))
            return b
        pending=bytearray()
        pages=bytearray()
        for start,d,off,n in graph['regions']:
            while n:
                j,r=divmod(off,PAGE)
                take=min(n,PAGE-r,PAGE-len(pending))
                pending.extend(memoryview(checked(d,j))[r:r+take])
                n-=take
                off+=take
                if len(pending)==PAGE:
                    pages.extend(hashlib.sha256(pending).digest())
                    pending.clear()
        if pending:pages.extend(hashlib.sha256(pending.ljust(PAGE,b'\0')).digest())
        (plan/'image.pages').write_bytes(pages)
    print('linked',len(graph['bindings']),'operands',len(graph['regions']),'spans',len(pages)//32,'authenticated pages')
if __name__=='__main__':compile_pages()

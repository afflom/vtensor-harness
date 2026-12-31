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
    filename, adapter = 'provider.rs','numerical-host.patch'
    vendor = out/'products'/filename
    with (base/'system'/adapter).open('rb') as changes:
        linked = subprocess.run(['patch','-s','--batch','--forward','--fuzz=0','-o','-',vendor],
            stdin=changes, stdout=subprocess.PIPE, check=True)
    target = plan/filename
    if not target.exists() or target.read_bytes() != linked.stdout:
        target.write_bytes(linked.stdout)


def decoder():
    # The offline layout reader requires the exact admitted record. The
    # firmware linker additionally regenerates it from the addressed DAGs.
    pins=json.loads((base/'checks/provider.json').read_text())
    data=(base/'system/decoder.json').read_bytes()
    if hashlib.sha256(data).hexdigest()!=pins['decoderRecord']:
        raise ValueError('unbound decoder record')
    model=json.loads(data)['admission']['prismModel']
    if model['modelKappa']!=pins['decoder']:
        raise ValueError('unbound decoder identity')
    from cover import lower
    lower(model['facets']['desiredState']['acquisition'])
    return model['facets']['desiredState']['execution']['relations']

def schedule(p, link):
    count=p['layers']
    if len(p['compression'])!=count or len(p['recurrent'])!=count or not 0<=p['predictions']<count:
        raise ValueError('inconsistent checkpoint topology')
    conditioned=set(p['embedding']['layers'])
    if not conditioned.issubset(range(count)) or len(conditioned)!=len(p['embedding']['layers']):
        raise ValueError('invalid conditioning placement')
    for i,(memory,pool) in enumerate(zip(p['recurrent'],p['compression'],strict=True)):
        if type(memory) is not bool or type(pool) is not int or pool<0 or (memory and pool):
            raise ValueError('invalid state transition')
        kind='recurrent' if memory else 'indexed' if pool else 'attention'
        body=link['variants'][kind]
        yield (link['condition']+body if i in conditioned else body)

def names(items):
    return [name for item in items for name in (item if isinstance(item,list) else [item])]

def symbol(name):
    return name.removesuffix('.weight').replace('.','_')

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
    # A selected product family owns a single strided record. All
    # constituents share the selector and retain their graph order.
    def family(keys):
        cardinalities={tensors[k]['shape'][-1] for k in keys}
        if cardinalities!={p['expert']} or not p['expert']:
            raise ValueError('inconsistent routed family')
        widths=[]
        for key in keys:
            width,tail=divmod(tensors[key]['bytes'],p['expert'])
            if tail or not width:raise ValueError(key)
            widths.append(width)
        pitch=sum(widths)
        address=cursor
        for key,width in zip(keys,widths,strict=True):
            bind(key,address,pitch)
            address+=width
        for ordinal in range(p['expert']):
            for key,width in zip(keys,widths,strict=True):
                emit(tensors[key],ordinal*width,width)
    link=decoder()['layout']
    for name in link['input']:tensor(name)
    end=p['layers']-p['predictions']
    for i,body in enumerate(schedule(p,link)):
        if i==end:
            for name in link['readout']:tensor(name)
        prefix=f'blk.{i}.'
        for item in body:
            if isinstance(item,list):family([prefix+label for label in item])
            else:tensor(prefix+item)
        # Preserve unrequested predictor data in the immutable volume.
        # The trunk receives no capability to read those private operands.
        if i>=end:
            for name in sorted(n for n in tensors if n.startswith(prefix) and n not in links):
                tensor(name)
    if end==p['layers']:
        for name in link['readout']:tensor(name)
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
        @lru_cache(maxsize=len(segments)+len(decoder()["groups"]["routed"]))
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

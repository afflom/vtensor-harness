"""Compile the model schedule to statically indexed, linked Rust operands."""
from plan import *
from index import harness
from model import admitted_provider
import subprocess,re
os.chdir(base)
validate()
evidence,projection=admitted_provider()
console=json.loads(evidence)
if projection!=(out/'products/lifecycle.rs').read_bytes():
    raise ValueError('staged lifecycle differs from verified provider')
graph=json.loads((plan/'graph.json').read_text())
from audit import audit
print("Verified operand coverage",audit(graph,json.loads((out/"operands.json").read_text())["operands"]))
if layout()!=dict(graph,regions=list(map(tuple,graph['regions']))):raise ValueError('stale graph')
if (plan/'image.pages').stat().st_size!=((graph['bytes']+PAGE-1)//PAGE)*32:
    raise ValueError('incomplete page table')
source=(out/'catalog.rs').read_text()
text=[source.split('pub const MODEL:')[0],source[source.index('pub const PAGE:'):source.index('pub const SIZES:')]]
text+=source[source.index('pub static RANGES:'):].splitlines()
text+=['pub const MODEL:&str="'+console['admission']['modelKappa']+'";',
       None,
       'pub const WEIGHT_BYTES:usize='+str(graph['bytes'])+';',
       'pub static DIGESTS:&[u8]=include_bytes!("image.pages");']
ports=re.findall(r'^\s+(\w+),$',(base/'src/ports.rs').read_text(),re.M)
params=json.loads((out/'operands.json').read_text())['parameters']
slots=[[0]*len(ports) for _ in range(params['layers']+1)]
weights=[]
shared=[]
for name,(off,nbytes,fmt,width,rows,count,pitch) in graph['bindings'].items():
    if name.startswith('blk.'):
        _,layer,label=name.split('.',2)
        layer=int(layer)
    else:label=name;layer=params['layers']
    weights.append(f'Weight{{disk:0,off:{off},len:{nbytes},fmt:{fmt},n:{width},rows:{rows},count:{count},pitch:{pitch}}}')
    if layer>=params['layers']-params['predictions'] and layer<params['layers']:continue
    port=ports.index(label.removesuffix('.weight').replace('.','_'))
    if slots[layer][port]:raise ValueError('aliased operand '+name)
    slots[layer][port]=len(weights)
    # Lower the existing decoder's unconditional operands exactly once.
    # Gathers, sparse queries and routed weights depend on selection.
    selected=ports[port] in ('token_embd','per_layer_token_embd','indexer_q_proj')
    decoded=rows==1 or ports[port] in ('ple_conv1d','ssm_conv1d')
    if count==1 and not selected and not decoded:
        shared.append((off//PAGE,(off+nbytes+PAGE-1)//PAGE))
runs=[]
for first,end in sorted(shared):
    if runs and first<=runs[-1][1]:
        runs[-1][1]=max(runs[-1][1],end)
    else:
        runs.append([first,end])
(plan/'shared.json').write_text(json.dumps(runs,separators=(',',':')))
# Each entry maps a logical byte interval to the packed payload, excluding
# its identity page. The same page union is used by both providers.
mapping=[]
packed=0
for first,end in runs:
    mapping.append((first*PAGE,end*PAGE,packed))
    packed+=(end-first)*PAGE
text.append('#[cfg(target_os="none")] static ROM_INTERVALS:&[(usize,usize,usize)]=&'+str(mapping)+';')
text.append('#[cfg(target_os="linux")] static SHARED_RANGES:&[(usize,usize)]=&'+str([(a*PAGE,(b-a)*PAGE) for a,b in runs])+';')

if not all(any(layer[i] for layer in slots)for i in range(len(ports))):raise ValueError('missing consumer')
text+=['static LINKED:&[Weight]=&['+',\n'.join(weights)+'];',
       'static BINDINGS:&[[usize;'+str(len(ports))+']]=&'+str(slots)+';']
print('bound',len(weights),'weights and',len(ports),'typed ports')
link_adapters()
# Generate the resident trunk from the checkpoint topology. Fail at link time
# if a scheduled port is absent, or if a bound port has no consumer.
def require(i,roles):
    have={p for p,idx in zip(ports,slots[i]) if idx}
    if have!=roles:raise ValueError((i,roles-have,have-roles))
def prefix(*names):return {x for x in ports if x.startswith(names)}
stages=[]
for i in range(params['layers']-params['predictions']):
    recurrent=params['recurrent'][i]
    ple=i in params['embedding']['layers']
    roles=prefix('ffn_','hc_')
    if ple:roles|=prefix('ple_')
    roles|=(prefix('ssm_')|{'attn_qkv_gate'}) if recurrent else (prefix('attn_')-{'attn_qkv_gate'})
    if params['compression'][i]:roles|=prefix('indexer_')
    require(i,roles)
    stages.append(dict(layer=i,conditional=ple,recurrent=recurrent,ports=sorted(roles)))
require(params['layers'],prefix('output','token_embd','per_layer_token_embd'))
(plan/'stages.json').write_text(json.dumps(stages,sort_keys=True,separators=(',',':')))
subprocess.run(['node','system/emit.mjs',harness],check=True,
               input=json.dumps(dict(console=evidence.decode(),source=projection.decode(),ports=ports)).encode())
# Project the admitted live roles onto the actual checkpoint once. Price
# allocator classes at link time. Only the last stage may omit its output.
regions=json.loads((plan/'regions.json').read_text())
geometry=list(graph['bindings'].values())
def workspace(stage,observation):
    total=params['h']*params['streams']
    def size(n):return 1 << (n-1).bit_length()
    for role in regions[observation]:
        binding=slots[stage['layer']][ports.index(role)]
        if not binding:continue
        _,_,_,n,m,count,pitch=geometry[binding-1]
        uses=params['slot'] if pitch else 1
        if not 0<uses<=count:raise ValueError('invalid selection geometry')
        total+=uses*(size(n)+size(m))
    return total
trunk=[workspace(stage,'stage_output') for stage in stages]
for name,tail in [('ADVANCE','state_only'),('OBSERVE','stage_output')]:
    peak=max([*trunk[:-1],workspace(stages[-1],tail)])
    text.append(f'pub const {name}_WORKSPACE:usize={peak}*size_of::<f32>();')
text[text.index(None)]='pub const PLAN:&str="'+(plan/'root').read_text()+'";'
from immutable import identity
key=identity((plan/'root').read_text(),PAGE,runs)
text.append('pub const SHARED_PAGES:usize='+str(sum(b-a for a,b in runs))+';')
text.append('pub const SHARED_ID:[u8;32]='+str(list(key))+';')
source='\n'.join(text)
source+='\npub const STAGES:&[(usize,bool,bool)]=&['+','.join('(%d,%s,%s)'%(s['layer'],str(s['conditional']).lower(),str(s['recurrent']).lower()) for s in stages)+'];'
(plan/'catalog.rs').write_text(source)

"""Compile the model schedule to statically indexed, linked Rust operands."""
from plan import *
from index import harness
import subprocess,re
os.chdir(base)
validate()
graph=json.loads((plan/'graph.json').read_text())
from audit import audit
print("Verified operand coverage",audit(graph,json.loads((out/"operands.json").read_text())["operands"]))
if layout()!=dict(graph,regions=list(map(tuple,graph['regions']))):raise ValueError('stale graph')
if (plan/'image.pages').stat().st_size!=((graph['bytes']+PAGE-1)//PAGE)*32:
    raise ValueError('incomplete page table')
source=(out/'catalog.rs').read_text()
text=[source.split('pub const MODEL:')[0],source[source.index('pub const PAGE:'):source.index('pub const SIZES:')]]
text+=source[source.index('pub static RANGES:'):].splitlines()
console=json.loads((base/'system/console.json').read_text())
text+=['pub const MODEL:&str="'+console['admission']['modelKappa']+'";',
       None,
       'pub const WEIGHT_BYTES:usize='+str(graph['bytes'])+';',
       'pub static DIGESTS:&[u8]=include_bytes!("image.pages");']
ports=re.findall(r'^\s+(\w+),$',(base/'src/ports.rs').read_text(),re.M)
params=json.loads((out/'operands.json').read_text())['parameters']
slots=[[0]*len(ports) for _ in range(params['layers']+1)]
weights=[]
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
if not all(any(layer[i] for layer in slots)for i in range(len(ports))):raise ValueError('missing consumer')
text+=['static LINKED:&[Weight]=&['+',\n'.join(weights)+'];',
       'static BINDINGS:&[[usize;'+str(len(ports))+']]=&'+str(slots)+';']
print('bound',len(weights),'weights and',len(ports),'typed ports')
# Split the pinned provider into its numerical contract and optional block API.
# Preserve the SDK's implementation of activation, compute and settlement.
vendor=out/'products/provider.rs'
with (base/'system/numerical-host.patch').open('rb') as changes:
    linked=subprocess.run(['patch','-s','--batch','--forward','--fuzz=0','-o','-',vendor],
        stdin=changes,stdout=subprocess.PIPE,check=True)
if not (plan/'provider.rs').exists() or (plan/'provider.rs').read_bytes()!=linked.stdout:
    (plan/'provider.rs').write_bytes(linked.stdout)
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
subprocess.run(['node','system/emit.mjs',harness],check=True)
text[text.index(None)]='pub const PLAN:&str="'+(plan/'root').read_text()+'";'
source='\n'.join(text)
source+='\npub const STAGES:&[(usize,bool,bool)]=&['+','.join('(%d,%s,%s)'%(s['layer'],str(s['conditional']).lower(),str(s['recurrent']).lower()) for s in stages)+'];'
(plan/'catalog.rs').write_text(source)

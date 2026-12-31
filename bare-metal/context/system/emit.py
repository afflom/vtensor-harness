"""Compile the model schedule to statically indexed, linked Rust operands."""
from plan import *
from index import harness
from model import admitted_provider
import subprocess
os.chdir(base)
validate()
from volume import session_plan
session_plan()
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
relation=decoder()
ports=relation['ports']
params=json.loads((out/'operands.json').read_text())['parameters']
slots=[[0]*len(ports) for _ in range(params['layers']+1)]
weights=list(graph['bindings'].values())
bindings=[]
for idx,(name,(off,nbytes,fmt,width,rows,count,pitch)) in enumerate(graph['bindings'].items(),1):
    if name.startswith('blk.'):
        _,layer,label=name.split('.',2)
        layer=int(layer)
    else:label=name;layer=params['layers']
    if layer>=params['layers']-params['predictions'] and layer<params['layers']:continue
    port=ports.index(symbol(label))
    if slots[layer][port]:raise ValueError('aliased operand '+name)
    slots[layer][port]=idx
    bindings.append((ports[port],off,nbytes,count,pitch))
if not all(any(layer[i] for layer in slots)for i in range(len(ports))):raise ValueError('missing consumer')
text+=['LINKED',
       'static BINDINGS:&[[usize;'+str(len(ports))+']]=&'+str(slots)+';']
print('bound',len(weights),'weights and',len(ports),'typed ports')
link_adapters()
# Generate the resident trunk from the checkpoint topology. Fail at link time
# if a scheduled port is absent, or if a bound port has no consumer.
def require(i,roles):
    have={p for p,idx in zip(ports,slots[i]) if idx}
    if have!=roles:raise ValueError((i,roles-have,have-roles))
link=relation['layout']
stages=[]
for i,body in enumerate(schedule(params,link)):
    if i>=params['layers']-params['predictions']:break
    roles=set(map(symbol,names(body)))
    require(i,roles)
    stages.append(dict(layer=i,conditional=i in params['embedding']['layers'],
                       recurrent=params['recurrent'][i],ports=sorted(roles)))
require(params['layers'],set(map(symbol,link['readout']+link['input'])))
(plan/'stages.json').write_text(json.dumps(stages,sort_keys=True,separators=(',',':')))
# Shape inputs are indexed by admitted roles, independent of tensor names.
table=weights
geometry=dict(scan=params['attention'] if any(not s['recurrent'] for s in stages) else None,
              recurrence={key:params[key] for key in ('heads','groups','d','inner','kernel')}
              if any(s['recurrent'] for s in stages) else None,
              hidden=params['h'],streams=params['streams'],selected=params['slot'],
              stages=[{role:table[i-1][3:] for role,i in zip(ports,slots[stage['layer']]) if i}
                      for stage in stages])
subprocess.run(['node','system/emit.mjs',harness],check=True,
               input=json.dumps(dict(console=evidence.decode(),source=projection.decode(),ports=ports,bindings=bindings,page=PAGE,catalog=text,geometry=geometry,operands=weights,slots=slots)).encode())
text[text.index('LINKED')]=(plan/'linked.rs').read_text()
runs=json.loads((plan/"shared.json").read_text())
# Each entry maps a logical byte interval to the packed payload, excluding
# its identity page. The same page union is used by both providers.
mapping=[]
packed=0
for first,end in runs:
    mapping.append((first*PAGE,end*PAGE,packed))
    packed+=(end-first)*PAGE
# The final ordinal is an implicit raw suffix. Only actual extent indices
# occupy the guest's read-only directory.
rank_bits=max(0,len(mapping)-1).bit_length()
rank=next(bits for bits in (8,16,32,64) if bits>=rank_bits)
text.append(f'#[cfg(target_os="none")] type RomRank=u{rank};')
text.append('#[cfg(target_os="none")] static ROM_INTERVALS:&[(usize,usize,usize)]=&'+str(mapping)+';')


profiles=json.loads((plan/'profiles.json').read_text())
for name in ('advance','observe'):
    text.append(f'pub const {name.upper()}_WORKSPACE:usize={profiles["peaks"][name]};')
text[text.index(None)]='pub const PLAN:&str="'+(plan/'root').read_text()+'";'
from immutable import identity
key=identity((plan/'root').read_text(),PAGE,runs)
text.append('pub const SHARED_PAGES:usize='+str(sum(b-a for a,b in runs))+';')
text.append('pub const SHARED_ID:[u8;32]='+str(list(key))+';')
source='\n'.join(text)
source+='\n'+(plan/'stages.rs').read_text()
(plan/'catalog.rs').write_text(source)

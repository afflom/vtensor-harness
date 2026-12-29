"""Check collected runs without recomputing the model."""
from pathlib import Path
import re,json
base=Path(__file__).resolve().parents[1]
def read(n):return (base/'checks'/n).read_text()
def require(ok,reason):
    if not ok:raise ValueError(reason)
def predictions(trace):
    return re.findall(r'^prediction (\d+) token (\d+) scores (\d+) (blake3:[0-9a-f]+) bytes (.*)$',trace,re.M)
def history(trace):
    return tuple(map(int,re.search(r'^HISTORY reads (\d+) writes (\d+) received (\d+) sent (\d+) end (\d+)',trace,re.M).groups()))
arm=read('board-infer.log')
model=json.loads(read('hi.json'))
known=model['predictions'][0]
p,=predictions(arm)
require(int(p[0])+1==len(model['input']) and int(p[1])==known['token'] and int(p[2])==known['words'] and p[3]==known['hash'],'guest logits')
require(bytes(json.loads(p[4])).decode()==known['text'] and read('board-infer.out')==known['text']+'\n','guest output')
require('DONE requests 1 state Cold' in arm and history(arm)==(0,0,0,0,0),'short request archived unnecessary data')
split=read('split.log')
segments=[tuple(map(int,x)) for x in re.findall(r'^frontier (\d+)\.\.(\d+)',split,re.M)]
require(len(segments)>1 and all(a[1]==b[0] for a,b in zip(segments,segments[1:])),'split not exercised')
require(predictions(split)==predictions(read('control.log'))[:1],'batch split changed scores')
save=read('save.log')
resume=read('resume.log')
positions=int(re.search(r'^PREFIX (\d+) positions',save,re.M)[1])
saved=history(save)
restored=history(resume)
require(saved[1]>0 and saved[1]==restored[0] and saved[3]==restored[2] and restored[1]==0 and f'RESUMED {positions} positions' in resume,'archive mismatch')
require('Exact prefix round trip' in read('checkpoint.log'),'prefix mismatch')
require('context identity mismatch' in read('corrupt.log') and 'READY Ready' not in read('corrupt.log'),'corruption not rejected')
require('REJECT generation request outside model context' in read('board-refuse.log'),'oversize acceptance')
admitted={re.search(r'^ADMITTED (\w+)',t,re.M)[1] for t in [save,resume,arm,read('boot.log'),read('corrupt.log'),read('board-refuse.log')]}
require(len(admitted)==1,'different firmware across tests')
meta=json.loads((base/'checkpoint.json').read_text())
params=json.loads((base/'.local/operands.json').read_text())['parameters']
attn=params['attention']
groups=[params['compression'][s['layer']] for s in json.loads((base/'.local/system/stages.json').read_text()) if not s['recurrent']]
row=2*2*attn['groups']*attn['d']
cap=meta['geometry']['context_length']
require(cap==meta['context'] and all(f'declared {cap} batch' in t for t in [save,arm,resume]),'wrong context')
print(json.dumps(dict(provider=admitted.pop(),model_position_limit=cap,
    kv_payload_if_all_resident=cap*row*len(groups),
    selected_kv_payload_bound_after_query=sum((attn['top']//g*g+g-1 if g else cap)*row for g in groups),
    guest=dict(prompt=model['prompt'],raw_token=int(p[1]),score_count=int(p[2]),score_digest=p[3],seconds=float(re.search(r'^first_seconds (\S+)',arm,re.M)[1]),archive_writes=history(arm)[1]),
    saved=dict(positions=positions,extents=saved[1],bytes=saved[3],restore_writes=restored[1],corruption_refused=True),
    split_host_ranges=segments,synthetic_storage_test=read('context.log').strip()),indent=2))

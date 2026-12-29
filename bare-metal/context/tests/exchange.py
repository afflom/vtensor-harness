"""Verify actual text, the evaluated positions, all prediction digests and state continuity."""
from pathlib import Path
import re,json,sys
here=Path(__file__).resolve().parents[1]
checks=here/'checks'
def read(file):return (checks/file).read_text()
def require(ok,detail):
    if not ok:raise ValueError(detail)
expected=json.loads(read('hi.json'))['predictions'][0]
def audit(log,out):
    text=read(log)
    prompts=read('turns.txt').splitlines()
    lines=read(out).splitlines()
    chunks=text.split('TURN reused ')[1:]
    require(len(chunks)==len(lines)==len(prompts),'wrong turn count')
    result=[]
    for index,(transaction,question,answer) in enumerate(zip(chunks,prompts,lines)):
        reuse,added=map(int,re.match(r'(\d+) added (\d+) budget ',transaction).groups())
        positions=[int(x) for x in re.findall(r'^position (\d+) stages',transaction,re.M)]
        waves=[tuple(map(int,w)) for w in re.findall(r'^frontier (\d+)\.\.(\d+) stages (\d+) claims (\d+) fills (\d+)$',transaction,re.M)]
        if waves:
            require(not positions,'mixed serial and grouped schedules')
            positions=[i for start,end,*_ in waves for i in range(start,end)]
        preds=re.findall(r'^prediction (\d+) token (\d+) scores (\d+) (blake3:[0-9a-f]+) bytes ',transaction,re.M)
        require(preds and all(int(x[2])==expected['words'] for x in preds),'wrong scores')
        require(positions==list(range(reuse,reuse+added+len(preds)-1)),'skipped or duplicated positions')
        require([int(p[0]) for p in preds]==list(range(reuse+added-1,positions[-1]+1)),'readout outside turn')
        require(re.search(r'^SETTLED '+str(index+1)+r' .* stop true .*state Ready$',transaction,re.M),'missing model stop')
        pieces=re.findall(r'^prediction .* bytes (\[.*?\])$',transaction,re.M)
        require(len(pieces)==len(preds) and json.loads(pieces[-1])==[],'incomplete output receipt')
        emitted=b''.join(bytes(json.loads(piece)) for piece in pieces).decode('utf-8')
        require(bool(answer.strip()) and emitted==answer,'output text differs from prediction bytes')
        if index:require(reuse==result[-1]['last_position']+1,'did not continue')
        seconds=re.search(r'([0-9.]+)s to first text, ([0-9.]+)s total',transaction)
        record=re.search(r'^SETTLED .* fills (\d+) logical (\d+) blocks (\d+) state Ready$',transaction,re.M)
        transport=dict(zip(('fills','logical','blocks'),map(int,record.groups()),strict=True))
        if log in ['live.log','grouped.log']:
            require(len(waves)==len(preds),'unevaluated or repeated frontier')
            for j,((start,end,layers,claims,fills),pred) in enumerate(zip(waves,preds,strict=True)):
                require(start==(reuse if j==0 else waves[j-1][1]) and end==int(pred[0])+1,'prediction outside frontier')
                require(end-start==(added if j==0 else 1) and layers==len(stages) and claims>0,'invalid frontier')
            metrics=re.findall(r'^CONTRACTIONS demands (\d+) distinct (\d+) streams (\d+) unshared_bytes (\d+) streamed_bytes (\d+) fills (\d+) distinct_pages (\d+)$',transaction,re.M)
            require(len(metrics)==1,'missing demand receipt')
            d,u,k,a,b,f,v=map(int,metrics[0])
            require(0<k<=u<=d and 0<b<=a and f==transport['fills'],'inconsistent accounting')
            transport.update(demands=d,distinct_products=u,streams=k,unshared_bytes=a,streamed_bytes=b,distinct_pages=v)
        result.append(dict(work=transport,question=question,reply=answer,reused=reuse,input_positions=added,first_position=positions[0],last_position=positions[-1],prediction_digests=[x[3] for x in preds],prediction_ids=[int(x[1]) for x in preds],ttft=float(seconds[1]),elapsed=float(seconds[2])))
    require('state Cold' in text,'unclean shutdown')
    return result
def binding(log):
    match=re.search(r'^ADMITTED .* PLAN (\S+) pages (\d+)$',read(log),re.M)
    require(match,'missing admission record')
    return match.groups()
stages=json.loads((here/'.local/system/stages.json').read_text())
runs={}
for tag,log,out in [('control','control.log','control.out'),('serial','serial.log','serial.txt'),('grouped','grouped.log','grouped.txt'),('resident','live.log','answers.txt')]:
    require(binding(log)==binding('control.log'),'model plan or capacity mismatch')
    run=audit(log,out)
    if tag!='control':
        require(run[0]['reused']==int(re.search(r'tokens (\d+) blake3',read('prefix.log'))[1]),'wrong prefix')
        for x,y in zip(runs['control'],run,strict=True):
            for k in ['reply','prediction_digests','prediction_ids','last_position']:
                require(x[k]==y[k],k+' mismatch')
    runs[tag]=run
require(runs['control'][0]['reused']==0,'missing control')
for g,r in zip(runs['grouped'],runs['resident'],strict=True):
    for k in ['demands','distinct_products','streams','streamed_bytes','unshared_bytes','blocks']:
        require(g['work'][k]==r['work'][k],'page policy changed work')
required=sum(x['work']['unshared_bytes'] for x in runs['resident'])
streamed=sum(x['work']['streamed_bytes'] for x in runs['resident'])
page=json.loads((here/'.local/system/graph.json').read_text())['page']
totals={}
for tag,run in runs.items():
    totals[tag]={k:sum(x['work'][k] for x in run) for k in ['fills','logical','blocks']}
    totals[tag]['provider_bytes']=totals[tag]['fills']*page
print(json.dumps(dict(provider_page_bytes=page,totals=totals,projection_bytes=dict(per_use=required,grouped=streamed),plan=binding('live.log')[0],pages=int(binding('live.log')[1]),scores_per_prediction=expected['words'],runs=runs),indent=2))

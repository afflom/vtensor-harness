"""Reconstruct the expected source slice for every compiled binding."""
import json
from pathlib import Path
import sys
from media import admitted,Image, BASE, sha, encode

def audit(plan,operands):
    # Invert the binding table independently of traversal and layer order.
    spans=[]
    sources=[]
    if len(operands)!=len(plan['bindings']):
        raise ValueError('operand count')
    for w in operands:
        base,size,fmt,n,m,c,pitch=plan['bindings'][w['name']]
        if [n,m,c]!=(w['shape']+[1,1])[:3] or size!=w['bytes'] or fmt!=w['format']:
            raise ValueError('wrong representation '+w['name'])
        disk=plan['sources'].index(w['source'])
        sources.append((disk,w['offset'],w['offset']+size))
        count=c if pitch else 1
        width,tail=divmod(size,count)
        if tail or not width:raise ValueError('invalid extent')
        for i in range(count):
            spans.append([base+i*pitch,disk,w['offset']+i*width,width])
    for first,second in zip(sorted(sources),sorted(sources)[1:]):
        if first[0]==second[0] and first[2]>second[1]:
            raise ValueError('aliased source tensors')
    spans.sort()
    if spans!=list(map(list,plan['regions'])):
        raise ValueError('binding selects incorrect source extent')
    end=0
    for start,_,_,length in spans:
        if end!=start:raise ValueError('image gap or overlap')
        end+=length
    if end!=plan['bytes']:raise ValueError('coefficient size')
    return len(operands),len(spans),end

if __name__=='__main__':
    from plan import layout
    graph=layout()
    counts=audit(graph,json.loads((BASE/'.local/operands.json').read_text())['operands'])
    table=encode({field:graph[field] for field in ('sources','regions')})
    with admitted(Path(sys.argv[1])) as full:
        if sha(table)!=full.info['layout'] or counts[0]!=full.info['operands'] or counts[-1]!=full.info['length']:
            raise ValueError('different layout')
    print('Verified %d tensors, %d extents and %d coefficient bytes'%counts)

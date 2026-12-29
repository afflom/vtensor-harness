"""Reject invalid interval certificates before compiling an executable."""
import json,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'system'))
from audit import audit
model=json.loads((root/'.local/system/graph.json').read_text())
operands=json.loads((root/'.local/operands.json').read_text())['operands']
def reject(candidate,terms):
    try:audit(candidate,terms)
    except ValueError:return
    raise RuntimeError("admitted invalid layout")
print("Verified",audit(model,operands))
reject(dict(model,bytes=model['bytes']-1),operands)
reject(dict(model,regions=model['regions'][1:]),operands)
bad=dict(model['bindings'])
a,b=tuple(bad)[:2]
bad[b]=[bad[a][0],*bad[b][1:]]
reject(dict(model,bindings=bad),operands)
bad=dict(model['bindings'])
k=next(k for k,v in bad.items() if v[-1])
bad[k]=[*bad[k][:-1],bad[k][-1]-1]
reject(dict(model,bindings=bad),operands)
print("Refused incorrect length, missing region, alias and invalid expert pitch")

"""Run separately admitted observation closures on the same provider."""
from pathlib import Path
import subprocess
import sys
import tempfile

base=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(base/'system'))
import model

examples=base/'examples'
contract=(examples/'signal.json',(examples/'signal.kappa').read_text().strip())
source=examples/'signal.rs'

def check(image,ram):
    samples=[[0],[-128,127],[2,-1,5,9],list(range(-128,128)),[-3]*37]
    programs=set()
    for result in ('variation','energy','sum'):
        model.build(source,image,observation=('signal','moments',result),model=contract)
        frames=[(len(x),bytes(n & 255 for n in x)) for x in samples]
        frames.insert(1,(1,b'bad shape'))
        lines=list(model.run(image,ram,b'',frames))
        address,=[line for line in lines if line.startswith('PROGRAM ')]
        programs.add(address)
        assert lines[-1]==f'DONE requests {len(frames)} state Cold'
        assert [line for line in lines if line.startswith('REFUSAL ')]==['REFUSAL CancelActive']
        expected=[]
        for x in samples:
            # Independent identity, sum of squared pair differences.
            stats={'variation':sum((a-b)**2 for i,a in enumerate(x) for b in x[i+1:]),
                   'energy':sum(a*a for a in x),'sum':sum(x)}
            expected.append('VALUE '+str(stats[result]))
        expected.insert(1,'REJECT sample count')
        assert [s for s in lines if s.startswith(('VALUE ','REJECT '))]==expected
        print(address,result,expected,flush=True)
    assert len(programs)==3
    # A new kernel source cannot reuse a receipt from the original source.
    variant=image.parent/'changed.rs'
    variant.write_text(source.read_text()+'\n// distinct kernel revision\n')
    refuse(image.parent/'substitution.elf','unauthorized frame substitution',
           ('signal','moments','sum'),contract,variant)
    from itertools import accumulate
    admitted=(examples/'integral.json',(examples/'integral.kappa').read_text().strip())
    model.build(source,image,observation=('signal','history','output'),model=admitted)
    frames=[(len(x),bytes(n & 255 for n in x)) for x in samples]
    lines=list(model.run(image,ram,b'',frames))
    expected=['VALUE '+str(sum(y*y for y in accumulate(x))) for x in samples]
    assert [s for s in lines if s.startswith('VALUE ')]==expected
    assert lines[-1]==f'DONE requests {len(frames)} state Cold'
    print('Verified simultaneous state updates',expected)

def refuse(image,why,obs,admission,source=source):
    try:
        model.build(source,image,observation=obs,model=admission)
    except subprocess.CalledProcessError as error:
        if not error.stderr or why.encode() not in error.stderr:
            raise AssertionError(('unexpected refusal',why,error.stderr)) from error
        if image.exists():
            raise ValueError('published invalid image')
        print('Refused',why,flush=True)
    else:
        raise AssertionError(why)

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        image=Path(tmp)/'signal.elf'
        check(image,int(sys.argv[1]))
        invalid=Path(tmp)/'invalid.elf'
        refuse(invalid,'wrong model address',('signal','moments','sum'),(contract[0],contract[1][::-1]))
        refuse(invalid,'wrong numerical provider',('decoder','moments','energy'),contract)
        refuse(invalid,'unbound observation',('signal','moments','unknown'),contract)
        print('VERIFIED independent graph, closures, recovery and shutdown')

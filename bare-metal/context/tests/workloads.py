"""Run separately admitted observation closures on the same provider."""
from pathlib import Path
import json
import struct
import subprocess
import sys
import tempfile

base=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(base/'system'))
import model

examples=base/'examples'
contract=(examples/'signal.json',(examples/'signal.kappa').read_text().strip())

def check(image,ram,receipt):
    from programs import validate,identify
    images=validate(receipt.parent)
    expected_programs=json.loads(receipt.read_bytes())
    def authenticate(lines,admission,observation):
        entry,=[r for r in expected_programs['results']
                if (r['model'],r['observation'])==(admission[1],observation)]
        if [s for s in lines if s.startswith(('PLATFORM ','PROGRAM '))] != [
            'PLATFORM '+expected_programs['platform'],'PROGRAM '+entry['program']]:
            raise ValueError('unexpected observation binding')
        if identify(image)!=images[entry['program']]:
            raise ValueError('different observation binary')
        return 'PROGRAM '+entry['program']

    samples=[[0],[-128,127],[2,-1,5,9],list(range(-128,128)),[-3]*37]
    programs=set()
    for result in ('variation','energy','sum'):
        model.build(image,observation=('signal','moments',result),model=contract)
        frames=[(len(x),bytes(n & 255 for n in x)) for x in samples]
        frames.insert(1,(1,b'bad shape'))
        lines=list(model.run(image,ram,b'',frames))
        address=authenticate(lines,contract,result)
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
    try:
        model.build(image,observation=('signal','moments','sum'),model=contract,
                    diagnostic=base/'tests/notifications.rs')
    except ValueError as e:
        assert str(e)=='unauthorized frame substitution'
    else:
        raise AssertionError('published source substitution')
    from itertools import accumulate
    admitted=(examples/'integral.json',(examples/'integral.kappa').read_text().strip())
    model.build(image,observation=('signal','history','output'),model=admitted)
    frames=[(len(x),bytes(n & 255 for n in x)) for x in samples]
    lines=list(model.run(image,ram,b'',frames))
    expected=['VALUE '+str(sum(y*y for y in accumulate(x))) for x in samples]
    assert [s for s in lines if s.startswith('VALUE ')]==expected
    assert lines[-1]==f'DONE requests {len(frames)} state Cold'
    print(authenticate(lines,admitted,'output'),'Verified simultaneous state updates',expected)

    # Reuse the admitted integral equation under a different frame grammar.
    # Include a malformed final record, trailing data, overflow and recovery.
    bank=(examples/'bank.json',(examples/'bank.kappa').read_text().strip())
    model.build(image,observation=('bank','history','output'),model=bank)
    word=lambda n:struct.pack('<Q',n)
    from topology import physical_cores
    count=physical_cores()+1
    rows=[bytes((i+j) % 256 for j in range(1<<8)) for i in range(count)]
    request=(count,word(len(rows[0]))+b''.join(rows))
    def energy(row):
        return sum(x*x for x in accumulate(b if b<128 else b-256 for b in row))
    result='BANK '+str([energy(row) for row in rows])
    frames=[request,(2,b'x'),(2,word(2)+b'abc'),(2,word(1)+b'abc'),
            (2,word((1<<64)-1)),request]
    lines=list(model.run(image,ram,b'',frames))
    actual=[line for line in lines if line.startswith(('BANK ','REJECT '))]
    assert actual==[result,'REJECT short input','REJECT invalid record',
                    'REJECT trailing input','REJECT shape overflow',result],actual
    assert lines[-1]==f'DONE requests {len(frames)} state Cold'
    print(authenticate(lines,bank,'output'),'Verified independent mapped prefix energies, ownership, overflow and recovery',actual)


def refuse(image,why,obs,admission):
    try:
        model.build(image,observation=obs,model=admission)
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
        from series import current
        check(image,int(sys.argv[1]),Path(sys.argv[2]) if len(sys.argv)>2 else current()/'programs.json')
        invalid=Path(tmp)/'invalid.elf'
        refuse(invalid,'wrong model address',('signal','moments','sum'),(contract[0],contract[1][::-1]))
        refuse(invalid,'wrong numerical provider',('decoder','moments','energy'),contract)
        refuse(invalid,'unbound observation',('signal','moments','unknown'),contract)
        print('VERIFIED independent graph, closures, recovery and shutdown')

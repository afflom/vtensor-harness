"""Independently enumerate observation covers and try to break publication."""
from copy import deepcopy
from hashlib import sha256
from functools import cache
from itertools import combinations, groupby
from pathlib import Path
import json
import os
import sys
import tempfile
from types import SimpleNamespace
from unittest.mock import patch

base = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(base/'system'))
from cover import lower, partition
from immutable import acquisition, projections


def refuse(call,kind=ValueError):
    try:
        call()
    except kind:
        return
    raise AssertionError('unverified observation admitted')


def domain():
    count = 0
    for size in range(1,10):
        # All nonempty binary membership sets. Producer coordinates can
        # be separated by holes of any length in this finite domain.
        for mask in range(1,1<<size):
            pages = [i for i in range(size) if mask>>i&1]
            runs = []
            for _,members in groupby(enumerate(pages),lambda pair:pair[0]-pair[1]):
                indices = [i for _,i in members]
                runs.append((indices[0],indices[-1]+1))
            n = len(pages)
            for cap in range(1,size+2):
                result = partition(runs,size,cap)
                actual = [(worker,index+j,rank+j)
                          for worker,index,rank,width in result.intervals for j in range(width)]
                assert [(index,rank) for worker,index,rank in actual]==list(zip(pages,range(n)))
                census = [sum(w==i for w,_,_ in actual) for i in range(result.participants)]
                assert min(census)>0 and max(census)-min(census)<=1
                assert max(census)==result.peak
                assert [w for w,_,_ in actual]==sorted(w for w,_,_ in actual)
                assert len(result.intervals)<=len(runs)+result.participants-1
                assert (max(census),len(census))==optimum(n,cap)
                count += 1
    # Symbolic coverage. The solver must have no per-element table.
    bound = sys.maxsize
    enormous = partition([(0,bound)],bound,len(os.sched_getaffinity(0)))
    assert len(enormous.intervals)==enormous.participants
    for runs in ([],[(1,1)],[(0,3),(2,4)],[(0,1),(1,2)],[(0,5)],[(2,3),(0,1)],[(0,True)]):
        refuse(lambda: partition(runs,4,1))
    refuse(lambda: partition([(0,1)],1,0))
    print('Checked',count,'placement problems against all packed partitions')


@cache
def optimum(n,cap):
    candidates = []
    for k in range(1,min(cap,n)+1):
        for splits in combinations(range(1,n),k-1):
            widths = [b-a for a,b in zip((0,*splits),(*splits,n))]
            candidates.append((max(widths),k))
    return min(candidates)


def laws():
    law = json.loads((base/'system/decoder.json').read_bytes())['admission']['prismModel']['facets']['desiredState']['acquisition']
    program = acquisition()
    assert program==lower(law)
    changed = []
    def mutate(path, replacement):
        x = deepcopy(law)
        target = x
        for step in path[:-1]:
            target = target[step]
        target[path[-1]] = replacement
        changed.append(x)
    for name in law:
        x = deepcopy(law)
        del x[name]
        changed.append(x)
    for i,effect in enumerate(law['effects']):
        mutate(['effects'],law['effects'][:i]+law['effects'][i+1:])
        for j in range(len(effect)):
            mutate(['effects',i,j],'unbound')
    for name in law['coordinates']:
        mutate(['coordinates',name],'unbound')
    mutate(['validity'],law['validity'][:-1])
    mutate(['observation',1,1],'source')
    mutate(['observation',1,0],'unproved')
    mutate(['reduction',0],'maximum')
    mutate(['reduction',1],'ordinal')
    mutate(['placement','capacity'],'constant')
    mutate(['placement','objective'],list(reversed(law['placement']['objective'])))
    for x in changed:
        refuse(lambda: lower(x))
    print('Rejected',len(changed),'incomplete acquisition declarations')


def exposure():
    page = os.sysconf('SC_PAGE_SIZE')
    samples = [bytes([i])*page for i in range(9)]
    runs = [(0,2),(4,5),(7,len(samples))]
    chosen = [i for a,b in runs for i in range(a,b)]
    leaves = b''.join(sha256(p).digest() for p in samples)
    with tempfile.TemporaryFile() as f:
        f.write(b''.join(samples))
        f.flush()
        image = SimpleNamespace(info=dict(root='sample',page=page,leaves=0),
              elf=leaves,size=len(samples)*page,base=0,fd=f.fileno())
        trials = 0
        for cap in range(1,len(chosen)+2):
            with patch('os.sched_getaffinity',return_value=set(range(cap))):
                for mask in range(1<<len(chosen)):
                    damaged = [p for i,p in enumerate(chosen) if mask>>i&1]
                    for p in chosen:
                        os.pwrite(f.fileno(),b'x' if p in damaged else samples[p][:1],p*page)
                    try:
                        with projections(image,runs) as (fd,length,key,count):
                            assert not damaged
                            assert os.pread(fd,length,page)==b''.join(samples[p] for p in chosen)
                    except ValueError as failure:
                        assert damaged and str(failure)==f'invalid coefficient page {min(damaged)}'
                    trials += 1
        with patch('cover.ThreadPoolExecutor.submit',side_effect=RuntimeError('worker unavailable')), \
                patch('os.sched_getaffinity',return_value={0,1}):
            def acquire():
                with projections(image,runs):
                    raise AssertionError('published after worker failure')
            refuse(acquire,RuntimeError)
    print('Checked',trials,'sealed joins, refused missing worker')


if __name__=='__main__':
    domain()
    laws()
    exposure()

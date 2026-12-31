"""One GiB instrument trial. Expanded pairs are mathematical demand, not input bytes."""
from collections import Counter
from hashlib import sha256
from itertools import combinations
import json
from math import isqrt
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from models import RAM, base, model, machine
from placement import check
from programs import identify, validate
from streaming import geometry, run
from topology import write_image


def fixture(capacity):
    # The smallest stream for which even one byte per unordered pair
    # exceeds all RAM. There is no such allocation in the guest.
    n = (1 + isqrt(1 + 8*capacity))//2 + 1
    count = n*(n-1)//2
    if not count-(n-1) <= capacity < count:
        raise ValueError('invalid pair domain')
    body = bytes(i % 256 for i in range(n))
    changed = body[:-1]+bytes([body[-1] ^ 128])

    def expected(data):
        # Use frequencies of signed values to count all unordered pairs,
        # independently of the guest's count/sum/dot factorization.
        items = Counter(x if x < 128 else x-256 for x in data)
        return sum(a*b*(x-y)**2 for (x,a),(y,b) in combinations(items.items(),2))

    first, last = expected(body), expected(changed)
    if first == last or n*n*128**2 >= 1 << 127:
        raise ValueError('insufficient variation or precision')
    requests = [((n,body),f'VALUE {first}'), ((n,body),f'VALUE {first}'),
                ((n,changed),f'VALUE {last}'), ((n,changed[:-1]),'REJECT sample count'),
                ((n,body),f'VALUE {first}')]
    return requests, dict(samples=n,pairs=count,
                          payloads=[sha256(b).hexdigest() for (_,b),_ in requests])


def test(directory, live):
    platform = json.loads((directory/'programs.json').read_bytes())
    instrument = base/'examples/signal.json'
    address = instrument.with_suffix('.kappa').read_text().strip()
    row, = [r for r in platform['results'] if r['model']==address and r['observation']=='variation']
    linked = validate(directory)[row['program']]
    launch = json.loads((directory/'diskless.json').read_bytes())['launch']
    capacity = 1 << 30  # Acceptance machine specified for this experiment only.
    launch[launch.index('-m')+1] = str(capacity >> 20)+'M'
    launch[launch.index('-kernel')+1] = 'prism-moments.elf'
    size, width = geometry(dict(launch=launch))
    if (size!=capacity or launch.count('-m')!=1 or launch.count('-nic')!=1 or
            launch[launch.index('-nic')+1]!='none' or '-nodefaults' not in launch):
        raise ValueError('unexpected device')
    requests, shape = fixture(capacity)
    output = directory/'standalone.json'
    if live:
        with TemporaryDirectory() as tmp:
            binary = Path(tmp)/'program'
            model.build(binary,observation=('signal',row['workload'],row['observation']),
                        model=(instrument,address))
            if identify(binary)!=linked or model.config_size(binary):
                raise ValueError('wrong program or undeclared configuration')
            _, topology = machine(['qemu-system-aarch64'],os.environ.copy(),tmp,capacity >> 20)
            boot = Path(tmp)/launch[-1]
            write_image(boot,binary.read_bytes(),RAM+capacity,b'',topology,b'')
            seal = sha256(boot.read_bytes()).hexdigest()
            trial = run(boot,dict(sha256=seal,launch=launch),requests,kernel=boot.name)
    else:
        record = json.loads(output.read_bytes())
        trial = record['trial']
    events = trial['events']
    check('\n'.join(events),(linked['bank'],linked['stack']))
    if len(bytes.fromhex(trial['sha256']))!=32:
        raise ValueError('unsealed boot image')
    if events[1]!=f"TEAM cpus {width} stack_bytes {linked['stack']}":
        raise ValueError('unbound processors')
    if events[0].split()[-1]!=str(RAM+capacity):
        raise ValueError('wrong guest capacity')
    if [e for e in events if e.startswith(('PROGRAM ','PLATFORM '))] != [
            'PLATFORM '+platform['platform'],'PROGRAM '+row['program']]:
        raise ValueError('unbound computation')
    expected = ['READY Ready']
    for i,(_,value) in enumerate(requests,1):
        if value.startswith('REJECT '):
            expected.append('REFUSAL CancelActive')
        expected.extend([value,f'SETTLED {i} Ready','READY Ready'])
    expected.append(f'DONE requests {len(requests)} state Cold')
    actual = [e for e in events if e.startswith(('VALUE ','REJECT ','FAIL ','REFUSAL ','READY ','SETTLED ','DONE '))]
    if actual!=expected:
        raise ValueError(('invalid result or lifecycle',actual))
    if len(trial['requestNs'])!=len(requests) or min(trial['requestNs'])<=0:
        raise ValueError('unaccounted timing')
    payload = dict(launch=launch,program=linked['sha256'],domain=shape,
                   bootReserved=int(events[0].split()[-3])-RAM,trial=trial)
    if live:
        with output.open('x') as f:
            print(json.dumps(payload,indent=2),file=f)
    elif record!=payload:
        raise ValueError('changed input or launch binding')
    print('Verified standalone pairs',shape['pairs'],'samples',shape['samples'],'RAM',capacity)


if __name__=='__main__':
    test(Path(sys.argv[1]),sys.argv[2:]==['--run'])

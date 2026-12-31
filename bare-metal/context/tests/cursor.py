"""Independent checks of same-ordinal sharing and causal state on a serial input."""
from collections import Counter
from hashlib import sha256
from itertools import accumulate, combinations
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from models import RAM, base, machine, model
from placement import check, ownership
from programs import identify, validate
from streaming import geometry, run
from topology import write_image


def moments(data):
    frequencies = Counter(data)
    return sum(a*b*(x-y)**2 for (x,a),(y,b) in combinations(frequencies.items(),2))


def integral(data):
    return sum(x*x for x in accumulate(data))


def frames(size, oracle):
    pattern = bytes(range(256))
    body = (pattern*(size//len(pattern)+1))[:size]
    # Exercise the final coordinate even if the periodic source ends in zero.
    body = body[:-1]+b'\x81'
    for data in [body, b'\x7f\x80\x04']:
        yield (len(data),data),'VALUE '+str(oracle(memoryview(data).cast('b')))


def verify(directory, output, live, retained):
    programs = json.loads((directory/'programs.json').read_bytes())
    images = validate(directory)
    launch = json.loads((directory/'diskless.json').read_bytes())['launch']
    ram,cpus = geometry(dict(launch=launch))
    if launch[launch.index('-nic')+1]!='none' or '-nodefaults' not in launch:
        raise ValueError('external transport')
    size = ram+1
    if size**3*128**2 >= 1 << 127:
        raise ValueError('trial exceeds integer witness')
    record = {} if live else json.loads(output.read_bytes())
    cases = [('integral','output',integral),('signal','variation',moments)]
    observed = {}
    for name,result,oracle in cases:
        path = base/'examples'/(name+'.json')
        address = path.with_suffix('.kappa').read_text().strip()
        row, = [r for r in programs['results'] if (r['model'],r['observation'])==(address,result)]
        key = row['program']
        linked = images[key]
        requests = list(frames(size,oracle))
        launch[launch.index('-kernel')+1] = 'prism-'+name+'.elf'
        if live:
            with TemporaryDirectory() as tmp:
                source = Path(tmp)/'program'
                x = json.loads(path.read_bytes())['admission']['prismModel']['facets']['desiredState']['execution']
                model.build(source,observation=(x['capability'],row['workload'],result),model=(path,address))
                if identify(source)!=linked or model.config_size(source):
                    raise ValueError('unbound cursor executable')
                _, topology = machine(['qemu-system-aarch64'],os.environ.copy(),tmp,ram>>20)
                elf = Path(tmp)/launch[-1]
                write_image(elf,source.read_bytes(),RAM+ram,b'',topology,b'')
                transport = dict(launch=launch,sha256=sha256(elf.read_bytes()).hexdigest())
                trial = run(elf,transport,requests,kernel=elf.name)
        else:
            trial = record[key]['trial']
        events = trial['events']
        check('\n'.join(events),(linked['bank'],linked['stack']))
        ownership(events,active=False)
        if (events[0].split()[-1]!=str(RAM+ram) or
                events[1]!=f"TEAM cpus {cpus} stack_bytes {linked['stack']}" or
                len(bytes.fromhex(trial['sha256']))!=32):
            raise ValueError('unbound capacity, processor or image')
        expected = ['PLATFORM '+programs['platform'],'PROGRAM '+key,'READY Ready']
        for i,(_,answer) in enumerate(requests,1):
            if retained and i==1:
                expected.extend(['REFUSAL CancelActive','REJECT capacity'])
            else:
                expected.append(answer)
            expected.extend([f'SETTLED {i} Ready','READY Ready'])
        expected.append(f'DONE requests {len(requests)} state Cold')
        outputs = ('PLATFORM ','PROGRAM ','VALUE ','REFUSAL ','REJECT ','FAIL ','SETTLED ','READY ','DONE ')
        if [e for e in events if e.startswith(outputs)] != expected:
            raise ValueError(('observation or effect mismatch',events))
        if len(trial['requestNs'])!=len(requests) or min(trial['requestNs'])<=0:
            raise ValueError('invalid duration')
        observed[key] = dict(program=linked['sha256'],launch=list(launch),trial=trial,
            inputs=[dict(bytes=n,digest=sha256(b).hexdigest(),expected=v) for (n,b),v in requests])
        print(name,size,'bytes in',ram,'bytes of RAM',expected[3],expected[-1])
    if live:
        with output.open('x') as f:
            print(json.dumps(observed,indent=2),file=f)
    elif observed!=record:
        raise ValueError('different observation inputs or program')


if __name__=='__main__':
    folder = Path(sys.argv[1])
    mode = sys.argv[2:]
    if mode not in ([],['--run'],['--control'],['--record-control']):
        raise ValueError('unexpected trial')
    prior = mode in (['--control'],['--record-control'])
    verify(folder,folder/('cursor-control.json' if prior else 'cursor.json'),
           mode in (['--run'],['--record-control']),prior)

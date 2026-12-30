"""Check the physical row lease against discovered free space and a refused frame."""
import argparse
from itertools import accumulate
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import struct

from models import model, base
from placement import check, symbol
from programs import validate, identify


def geometry(events):
    check('\n'.join(events))
    boot, = (line.split() for line in events if line.startswith('BOOT '))
    team, = (line.split() for line in events if line.startswith('TEAM cpus '))
    free = int(boot[-1])-int(boot[-3])
    cpus = int(team[2])
    # Exceed the per-CPU share even before the lane table and output are
    # accounted for. A single CPU has no narrower nonempty placement.
    return free, cpus, free//max(cpus,2)+1


def data(count,width):
    return [bytes([1])*i + bytes(width-i) for i in range(1,count+1)]


def demands(events):
    free,cpus,width = geometry(events)
    count = cpus+1
    frame = (count, struct.pack('<Q',width)+b''.join(data(count,width)))
    yield frame
    yield 1, struct.pack('<Q',free+1)+bytes(free+1)
    yield frame


def verify(events,programs,images):
    free,cpus,width = geometry(events)
    count = cpus+1
    values = [sum(x*x for x in accumulate(row)) for row in data(count,width)]
    output = 'BANK '+str(values)
    result = [line for line in events if line.startswith(('BANK ','REJECT '))]
    if result != [output,'REJECT capacity',output] or events[-1] != 'DONE requests 3 state Cold':
        raise ValueError(('settlement or value',events))
    if [event for event in events if event.startswith('REFUSAL ')] != ['REFUSAL CancelActive']:
        raise ValueError('invalid owner at refusal')
    rows = [event.split() for event in events if event.startswith('EXTENT ')]
    if len(rows)!=2 or rows[0]!=rows[1]:
        raise ValueError('lease lost after refusal')
    lanes = int(rows[0][-1])
    if not (0 < lanes <= cpus and lanes*width <= free) or (cpus>1 and lanes>=cpus):
        raise ValueError('capacity exceeded')
    if rows[0] != f'EXTENT logical {count*width} live {lanes*width} width {width} consumers {lanes}'.split():
        raise ValueError('lease extent')
    if [s for s in events if s.startswith('PLATFORM ')] != ['PLATFORM '+programs['platform']]:
        raise ValueError('unknown platform')
    address, = [s.split()[1] for s in events if s.startswith('PROGRAM ')]
    linked = images[address]
    check('\n'.join(events),(linked['bank'],linked['stack']))
    print('Verified',cpus,'CPUs,',lanes,'simultaneous consumers,',width*lanes,'borrowed bytes and recovery')


if __name__=='__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('directory',type=Path)
    p.add_argument('--run',type=int,metavar='RAM_MIB')
    args = p.parse_args()
    path = args.directory/'frame-pressure.json'
    programs = json.loads((args.directory/'programs.json').read_bytes())
    images = validate(args.directory)
    if args.run is not None:
        with TemporaryDirectory() as tmp:
            image = Path(tmp)/'pressure.elf'
            examples = base/'examples'
            model.build(image,observation=('bank','history','output'),
                        model=(examples/'bank.json',(examples/'bank.kappa').read_text().strip()))
            trace = []
            for event in model.run(image,args.run,b'',demands(trace)):
                trace.append(event)
            check('\n'.join(trace),symbol(image))
            bank = (examples/'bank.kappa').read_text().strip()
            address, = [r['program'] for r in programs['results'] if r['model']==bank]
            if 'PROGRAM '+address not in trace or identify(image)!=images[address]:
                raise ValueError('wrong executable')
            verify(trace,programs,images)
            with path.open('x') as f:
                print(json.dumps(trace,indent=2),file=f)
    verify(json.loads(path.read_bytes()),programs,images)

"""Compare sealed standalone guests on the same frame larger than guest RAM."""
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import json
import math
import os
import re
from copy import deepcopy
import struct
import subprocess
import time

from models import machine, sample
from placement import check


def geometry(record):
    args = record['launch']
    if any(flag in args for flag in ('-drive','-device','-object','-initrd')):
        raise ValueError('unexpected boot input')
    return int(args[args.index('-m')+1].removesuffix('M')) << 20, int(args[args.index('-smp')+1])


def demands(ram):
    # The first row domain is just larger than the entire guest. The
    # successor uses every row, making a dropped tail independently visible.
    width = math.isqrt(ram)
    rows = ram//width + 1
    vector = [(i % 17)-8 for i in range(width)]
    large = sample(vector, [rows,1])
    small = sample([-1], [1])
    return width,rows,[large,small]


def authenticated(image, record):
    data=image.read_bytes()
    if sha256(data).hexdigest()!=record['sha256']:
        raise ValueError('unbound diskless image '+str(image)+' expected '+record['sha256'])
    return data


def run(image, record, requests, *, kernel='prism-linear.elf'):
    data=authenticated(image, record)
    digest=record['sha256']
    with TemporaryDirectory() as folder:
        root = Path(folder)
        if Path(kernel).name != kernel:
            raise ValueError('invalid kernel name')
        elf = root/kernel
        # The process receives a kernel only. Arguments are rebuilt below
        # from trusted board construction and checked against both receipts.
        elf.write_bytes(data)
        ram,cpus = geometry(record)
        with TemporaryDirectory() as planning:
            cmd,_ = machine(['qemu-system-aarch64'],os.environ.copy(),planning,ram>>20)
        cmd += ['-chardev','stdio,id=board,signal=off','-serial','chardev:board','-kernel',elf.name]
        if cmd != record['launch']:
            raise ValueError('unexpected launcher contract')
        trace = []
        frames = iter([frame for frame,_ in requests]+[(0,b'')])
        times = []
        with subprocess.Popen(cmd, cwd=root, stdin=subprocess.PIPE, stdout=subprocess.PIPE) as guest:
            try:
                for raw in guest.stdout:
                    line = raw.decode().strip()
                    trace.append(line)
                    if line.startswith('FAIL '):
                        raise ValueError(line)
                    if line == 'READY Ready':
                        tag,body = next(frames)
                        start = time.monotonic_ns()
                        guest.stdin.write(struct.pack('<QQ',len(body),tag)+body)
                        guest.stdin.flush()
                    if line.startswith('SETTLED '):
                        times.append(time.monotonic_ns()-start)
                    if line.startswith('DONE '):
                        break
            finally:
                guest.terminate()
        if list(root.iterdir()) != [elf] or sha256(elf.read_bytes()).hexdigest() != digest:
            raise ValueError('persistent effect')
        return dict(sha256=digest,events=trace,requestNs=times)


def verify(pair,records,dimensions):
    ram,cpus = geometry(records['candidate'])
    width,rows,requests = dimensions
    if set(pair)!=set(records):
        raise ValueError('different comparison domain')
    if width*rows <= ram:
        raise ValueError('test did not exceed RAM')
    for tag,record in records.items():
        test = pair[tag]
        trace = test['events']
        if test['sha256'] != record['sha256'] or geometry(record) != (ram,cpus):
            raise ValueError('inconsistent boot evidence')
        if trace[:trace.index('READY Ready')] != record['events'][:record['events'].index('READY Ready')]:
            raise ValueError('different startup')
        check('\n'.join(trace))
        if len(test['requestNs']) != len(requests) or not all(t>0 for t in test['requestNs']):
            raise ValueError('missing timing')
        settlements = [line for line in trace if line.startswith('SETTLED ')]
        if (trace[-1] != f'DONE requests {len(requests)} state Cold'
                or trace.count('READY Ready')!=len(requests)+1
                or settlements!=[f'SETTLED {i+1} Ready' for i in range(len(requests))]):
            raise ValueError('unsettled guest')
        results = [expected for _,expected in requests]
        legacy = tag == 'previous' and not any(e.startswith('PROGRAM ') for e in record['events'])
        if legacy:
            results[0] = 'REJECT capacity'
        if [e for e in trace if e.startswith(('VALUES ', 'REJECT '))] != results:
            raise ValueError(('incorrect observation',trace,results))
        if not legacy:
            observed = [tuple(map(int,m.groups())) for line in trace if
                (m:=re.fullmatch('EXTENT logical (\\d+) live (\\d+) width (\\d+) consumers (\\d+)',line))]
            required = [(width,rows),(rows,1),(1,1)]
            for (logical,live,span,users),(w,n) in zip(observed,required,strict=True):
                if (logical,live,span,users) != (w*n,w*min(cpus,n),w,min(cpus,n)):
                    raise ValueError('wrong extent or consumer domain')
            if any(e.startswith('REFUSAL ') for e in trace):
                raise ValueError('unrequested refusal')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('control',type=Path)
    parser.add_argument('candidate',type=Path)
    parser.add_argument('--images',nargs=2,type=Path)
    args = parser.parse_args()
    records = {name:json.loads((folder/'diskless.json').read_bytes())
               for name,folder in [('previous',args.control),('candidate',args.candidate)]}
    dimensions = demands(geometry(records['candidate'])[0])
    path = args.candidate/'streaming.json'
    if args.images:
        if path.exists():
            raise ValueError('use a fresh trial')
        pair = {tag:run(image,record,dimensions[2])
                for (tag,record),image in zip(records.items(),args.images,strict=True)}
        verify(pair,records,dimensions)
        with path.open('x') as file:
            print(json.dumps(pair,indent=2),file=file)
    measured = json.loads(path.read_bytes())
    verify(measured,records,dimensions)
    for prefix in ('PROGRAM ','EXTENT ','SETTLED ','VALUES '):
        altered = deepcopy(measured)
        events = altered['candidate']['events']
        pos = next(i for i,e in enumerate(events) if e.startswith(prefix))
        events[pos] += '0'
        try:
            verify(altered,records,dimensions)
        except ValueError:
            continue
        raise ValueError(('altered comparison accepted',prefix))
    print('Verified diskless extent, ordered result and subsequent frame across both guests')

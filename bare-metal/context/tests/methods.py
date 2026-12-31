"""Measure exposed A64 bodies of recorded methods. No performance inference."""
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from instructions import decode, output
from origins import compile_reader, parse


def methods(records, work):
    files = json.loads((records / 'recording.json').read_bytes())
    reader = compile_reader(work)
    sources = {}
    for path, body in files.items():
        if not path.startswith('.local/system/'):
            continue
        source = work / Path(path).name
        with source.open('x') as handle:
            handle.write(body)
        sources[str(source)] = path
    recognized = {}
    for row in parse(reader, sources):
        if row['kind'] != 'method':
            continue
        key = row['receiver'] + '::' + row['name']
        if key in recognized:
            raise ValueError(('ambiguous recorded method', key))
        recognized[key] = sources[row['file']]
    return recognized


def inspect(folder, expected, methods, work, instructions):
    with ZipFile(folder / 'prism-board-chat.pyz') as archive:
        data = archive.read('firmware')
    return disassemble(data, expected, methods, work, instructions)


def disassemble(data, expected, methods, work, instructions):
    if sha256(data).hexdigest() != expected:
        raise ValueError('comparison firmware mismatch')
    elf = work / 'kernel.elf'
    elf.write_bytes(data)
    header = output('readelf', '-SW', elf)
    start, offset, size = (int(x, 16) for x in re.search(
        r'\] \.text\s+PROGBITS\s+(\w+)\s+(\w+)\s+(\w+)', header).groups())
    bodies = {}
    for line in output('nm', '-C', '-S', elf).splitlines():
        hit = re.fullmatch(r'(\w+) (\w+) [tT] (<(?:\w+::)*(\w+)>::(\w+)(?:::<.*>)?)', line)
        if not hit:
            continue
        method = hit[4] + '::' + hit[5]
        if method not in methods:
            continue
        address, length = int(hit[1], 16), int(hit[2], 16)
        if not start <= address < address + length <= start + size:
            raise ValueError(('outside executable region', hit[3]))
        pos = offset + address - start
        if hit[3] in bodies:
            raise ValueError(('ambiguous method instance', hit[3]))
        raw = data[pos:pos+length]
        decoded = list(instructions(raw, address))
        bodies[hit[3]] = (method, sha256(raw).hexdigest(), decoded)
    return bodies


def report(records, previous, candidate):
    run = json.loads((records / 'result.json').read_bytes())
    with TemporaryDirectory() as directory, decode() as disasm:
        work = Path(directory)
        units = methods(records, work)
        images = {label: run[label]['firmware'] for label in ('previous', 'candidate')}
        old, new = (inspect(folder, images[label], units, work, disasm)
                    for label, folder in [('previous', previous), ('candidate', candidate)])
    matches = {}
    for name in sorted(old.keys() & new.keys()):
        key, before, left = old[name]
        _, after, right = new[name]
        # Offsets and constants remain visible. Equal mnemonic sequences
        # alone cannot establish instruction or numerical equivalence.
        different = Counter((a.split()[0], b.split()[0])
                            for a,b in zip(left, right) if a != b)
        matches[name] = dict(
            method=key, previous=before, candidate=after,
            instructions=[len(left),len(right)],
            changed=[[a,b,n] for (a,b),n in sorted(different.items())],
            unpaired=abs(len(left)-len(right)))
    return dict(images=images, units=units, compared=matches,
                previousOnly=sorted(old.keys()-new.keys()),
                candidateOnly=sorted(new.keys()-old.keys()),
                withoutMatchedBody=sorted(set(units)-{v['method'] for v in matches.values()}))


def check(records, linked=None):
    run = json.loads((records / 'result.json').read_bytes())
    observed = json.loads((records / 'methods.json').read_bytes())
    if observed['images'] != {k:run[k]['firmware'] for k in ('candidate','previous')}:
        raise ValueError('unrelated firmware pair')
    paired = observed['compared']
    exposed = {row['method'] for row in paired.values()}
    if (not exposed <= set(observed['units']) or
            observed['withoutMatchedBody'] != sorted(set(observed['units'])-exposed)):
        raise ValueError('missing method disposition')
    for row in paired.values():
        left,right = row['instructions']
        changed = sum(n for _,_,n in row['changed'])
        if (row['unpaired'] != abs(left-right) or changed > min(left,right)
                or any(n <= 0 for _,_,n in row['changed'])):
            raise ValueError('inconsistent instruction delta')
    if linked is None:
        return
    with TemporaryDirectory() as directory, decode() as disasm:
        work = Path(directory)
        units = methods(records, work)
        if units != observed['units']:
            raise ValueError('changed method definitions')
        current = disassemble(linked.read_bytes(), observed['images']['candidate'], units, work, disasm)
    if set(current) != set(paired) | set(observed['candidateOnly']):
        raise ValueError('changed method instances')
    for name,row in paired.items():
        key, stamp, body = current[name]
        if (key, stamp, len(body)) != (row['method'],row['candidate'],row['instructions'][1]):
            raise ValueError(('different linked body',name))
    print('Verified',len(paired),'paired AArch64 method bodies,',
          len(observed['withoutMatchedBody']),'without a matched standalone symbol')


if __name__ == '__main__':
    print(json.dumps(report(*map(Path,sys.argv[1:])),indent=2,sort_keys=True))

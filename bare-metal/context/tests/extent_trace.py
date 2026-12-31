"""Capture allocator transitions without changing the guest ELF or firmware.

The observer sees only RAM partition metadata, never ROM or owner payloads.
The private RAM backing is an anonymous host descriptor, discarded at exit.
"""
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys

from instructions import base, decode, output
from processor import PROFILE, inspect, placement
from control import require, intervals, WORD, transfer

here = base/'tests'


def linked(path):
    elf = path.read_bytes()
    result,_,_,text,*_ = inspect(elf,placement(elf))
    code = intervals(elf,text,result['functions'],result['literalBytes'],[])
    origin,offset,size = text[3:6]
    fields = re.findall(r'pub\(super\) (\w+):usize,', (base/'.local/system/platform.rs').read_text()
                        .split('pub struct Partition{')[1].split('}')[0])
    free = PROFILE['extents']['record']
    word = struct.calcsize('<Q')
    span = {}
    for line in output('nm','-SC',path).splitlines():
        columns = line.split(maxsplit=3)
        if len(columns) < 4:
            continue
        pc, length, typ, name = columns
        if name.endswith('::platform::Partition>::first'):
            kind = 'search'
        elif name.endswith('::heap::SPACE'):
            kind = 'space'
        elif '::heap::Heap as core::alloc::global::GlobalAlloc>::' in name:
            kind = name.split('::')[-1]
        elif name.endswith('::context::admit'):
            kind = 'admit'
        elif '::decode::Sequence>::predict::<' in name and name.endswith('>'):
            kind = 'observe'
        else:
            continue
        require(kind not in span, 'ambiguous partition boundary')
        span[kind] = int(pc,16), int(length,16)
    space, extent = span.pop('space')
    search, body = span.pop('search')
    require(set(span)=={'alloc','dealloc','admit','observe'}, 'unknown effect')
    from directory import linked as recover
    directory = recover(path)
    sources = {pc+WORD:word & 31 for pc,word in directory['references']}
    loads = []
    sites = {}
    with decode() as llvm:
        # GlobalAlloc's entry is insufficient. LLVM also embeds acquisitions
        # in its callers. Every acquisition consults the ordered complement.
        # Recover the direct calls except recursion and the outlined wrapper.
        alloc,n = span['alloc']
        # A64 ADRP addresses the page of the partition. A matching store
        # offset is only a candidate. Replay must witness actual custody.
        displacement = (space+fields.index('end')*word) % (1 << 12)
        for first,stop in code:
            at = offset+first-origin
            chunk = elf[at:at+stop-first]
            for i,op in enumerate(llvm(chunk, first)):
                pc = first+i*WORD
                if pc in sources:
                    require(re.fullmatch(r'ldr(?:b|h)?\s+[xw]\d+, \[x'+str(sources[pc])+
                                         r', [xw]\d+(?:, [^\]]+)?\]',op),
                            'unresolved directory consumer')
                    loads.append(pc)
                if op.startswith('bl\t'):
                    encoding, = struct.unpack_from('<I',chunk,i*WORD)
                    if transfer(pc,encoding,op)==('bl',search):
                        if not (search<=pc<search+body or alloc<=pc<alloc+n):
                            sites[pc] = 'inline'
                if re.fullmatch(r'str\s+x\d+, \[x\d+, #'+str(displacement)+r'\]',op):
                    sites[pc] = 'lease'
                    sites[pc+WORD] = '/lease'
        for name,(pc,n) in span.items():
            require(origin<=pc<pc+n<=origin+size,'missing code')
            sites[pc] = name
            start = offset+pc-origin
            for i,line in enumerate(llvm(elf[start:start+n],pc)):
                if line.split()[0]=='ret':
                    sites[pc+4*i] = '/'+name
            require('/'+name in sites.values(),'missing return')
    require(loads and sorted(loads)==sorted(sources),'unlinked lookup')
    return dict(elf=sha256(elf).hexdigest(),space=space,size=extent,sites=sites,
                directory=directory,loads=sorted(loads),
                fields=fields,record=free,origin=PROFILE['memory']['ram'],word=word)


def compile_probe(directory, contract):
    # Use the existing observer ABI and the admitted free-record permutation.
    text = (here/'observer.rs').read_text()
    abi = text[text.index('use std::collections'):text.index('#[derive(Default)]')]
    fields,free = contract['fields'],contract['record']
    require(contract['size']==len(fields)*struct.calcsize('<Q'), 'partition ABI drift')
    require(len(set(fields))==len(fields) and len(set(free))==len(free), 'aliased coordinates')
    sites = [(pc, True) for pc in contract['sites']]
    constants = dict(WORD=struct.calcsize('<Q'),ORIGIN=PROFILE['memory']['ram'],SPACE=contract['space'],
                     **{k.upper():fields.index(k) for k in ['base','head','frontier']},
                     **{k.upper():free.index(k) for k in ['end','left','right']})
    grant=contract['directory']
    constants.update(START=grant['address'],LENGTH=grant['bytes'],WIDTH=grant['width'])
    plan = '\n'.join(f'const {k}:usize={n};' for k,n in constants.items())
    plan += f'\ntype Inventory=[usize;{len(fields)}];\ntype Free=[usize;{len(free)}];\n'
    plan += f'const SITES:[(usize,bool);{len(sites)}]=' + str(sites).replace('True','true').replace('False','false')+';\n'
    stores = sorted(pc for pc,kind in contract['sites'].items() if kind=='lease')
    require(stores and all(contract['sites'][pc+WORD]=='/lease' for pc in stores),'missing store boundary')
    plan += f"const STORES:&[usize]=&{stores};\n"
    plan += f"const AFTER:&[usize]=&{[pc+WORD for pc in stores]};\n"
    plan += f"const BOUND:usize=SPACE+{fields.index('end')}*WORD;\n"
    plan += f"const LOADS:&[usize]=&{contract['loads']};\n"
    rs = directory/'probe.rs'
    rs.write_text('#![allow(dead_code,unused_imports)]\n'+abi+plan+(here/'extent_probe.rs').read_text())
    plugin = directory/'probe.so'
    subprocess.run(['rustc','--edition=2021','-O','-Dwarnings','-Coverflow-checks=yes',
                    '--crate-type','cdylib',rs,'-o',plugin],check=True)
    return plugin


def boot(directory, launcher, ram):
    contract = linked(base/'image/kernel.elf')
    probe = compile_probe(directory,contract)
    (directory/'contract.json').write_text(json.dumps(contract))
    name = 'qemu-system-aarch64'
    qemu = shutil.which(name)
    require(qemu,'QEMU missing')
    (directory/name).symlink_to(here/'trace_work.py')
    env = dict(os.environ, PATH=str(directory)+os.pathsep+os.environ['PATH'], PRISM_QEMU=qemu,
               PRISM_PROBE=str(probe),PRISM_LOOKUPS=str(directory/'reads'),PRISM_EVENTS=str(directory/'events'))
    prompt = (base/'checks/shared/raw.txt').read_text().strip()
    with (directory/'run.log').open('x') as log:
        return subprocess.run([sys.executable,launcher,'--trace','--ram',str(ram),'--raw',
                               '--tokens','1',prompt,'/new','/quit'],env=env,stderr=log,
                              stdout=subprocess.PIPE).returncode


def save(root, trials):
    import lzma
    from extent_replay import assess
    record = {}
    for case,directory in trials:
        contract = json.loads((directory/'contract.json').read_text())
        require(record.setdefault('contract',contract)==contract,'changed observer contract')
        trace = (directory/'run.log').read_text().split('qemu-system-')[0]
        data = (directory/'events').read_bytes()
        record[case] = assess(root,contract,case,trace,data)
        rows=[list(map(int,line.split())) for line in (directory/'reads').read_text().splitlines()]
        record.setdefault('lookups',{})[case]=rows
        with (root/('custody-'+case+'.log')).open('x') as f:
            f.write(trace)
        with lzma.open(root/('custody-'+case+'.xz'),'xb') as f:
            f.write(data)
    with (root/'custody.json').open('x') as f:
        print(json.dumps(record,indent=2),file=f)


def collect(folder, launcher):
    from tempfile import TemporaryDirectory
    from grant_receipt import thresholds
    ram = thresholds(folder,(folder/'pressure.log').read_text())[1]
    for case,capacity,status in [('declined',ram-1,1),('split',ram,0)]:
        with TemporaryDirectory() as tmp:
            work = Path(tmp).resolve()
            require(boot(work,launcher,capacity)==status,'wrong guest outcome')
            yield case,work


if __name__=='__main__':
    folder = Path(sys.argv[1])
    save(folder,collect(folder,Path(sys.argv[2])))

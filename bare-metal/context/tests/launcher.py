"""Check what the zip importer actually loads against the pinned source tree."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile
from zipimport import zipimporter
import argparse
import ast
import json
import os
import re
import subprocess
import sys

base = Path(__file__).resolve().parents[1]


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def modules():
    # Derive the closure from imports. A package cannot add an executable
    # or shadow an interpreter module. The split-volume builder and the
    # linker have local imports inside build-only functions in media.py.
    result = {}
    frontier = ['__main__']
    while frontier:
        stem = frontier.pop()
        name = stem+'.py'
        if name in result:
            continue
        source = (base/'system'/name).read_bytes()
        result[name] = source
        tree = ast.parse(source)
        if stem=='media':
            tree.body = [node for node in tree.body if not isinstance(node,ast.FunctionDef)
                         or node.name not in ('sources','seal')]
        for node in ast.walk(tree):
            if isinstance(node,ast.ImportFrom):
                require(not node.level,'relative import outside launcher')
                dependencies = [node.module]
            elif isinstance(node,ast.Import):
                dependencies = [item.name for item in node.names]
            else:
                continue
            for dependency in dependencies:
                if (base/'system'/(dependency+'.py')).is_file():
                    frontier.append(dependency)
    return result


def check_names(names, expected):
    require(len(names)==len(set(names)) and set(names)==set(expected),'ambiguous package inventory')


def identity(data):
    return dict(bytes=len(data),sha256=sha256(data).hexdigest())


def pinned():
    source = modules()
    for name in ('decoder.json','board.json'):
        source[name] = (base/'system'/name).read_bytes()
    source['provider.json'] = (base/'checks/provider.json').read_bytes()
    return source


def prefix_authority():
    size,digest = re.fullmatch(r'pub const SIZE:usize=(\d+);\npub const DIGEST:\[u8;32\]=(\[.*\]);\n',
                               (base/'src/origin.rs').read_text()).groups()
    return int(size),'blake3:'+bytes(json.loads(digest)).hex()


def record(path):
    source = pinned()
    firmware = (base/'image/kernel.elf').read_bytes()
    from processor import frame, placement
    frame(firmware, placement(firmware))
    source['firmware'] = firmware
    source['firmware.sha256'] = sha256(firmware).hexdigest().encode()
    source['prefix'] = (base/'.local/prefix.bin').read_bytes()
    # The volume may have an older boot prefix. It has its own attestation.
    sys.path.insert(0,str(base/'system'))
    from media import admitted
    with admitted(path.with_name('prism.img')) as volume:
        source['identity'] = volume.stamp.encode()
    loader = zipimporter(str(path.resolve()))
    with ZipFile(path) as archive:
        check_names(archive.namelist(),source)
        for name,value in source.items():
            require(archive.getinfo(name).file_size==len(value),'changed member size '+name)
            require(archive.read(name)==value and loader.get_data(name)==value,'unbound package member '+name)
            if name.endswith('.py'):
                code = loader.get_code(name[:-3])
                require(code==compile(value,code.co_filename,'exec',dont_inherit=True),
                        'different Python realization '+name)
    # Compute the same UOR address as the independent Rust prefix compiler.
    sdk = Path(os.environ.get('HARNESS',base/'../..')).resolve()/'node_modules/prism-code/src/blake3.mjs'
    digest = subprocess.check_output(['node','--input-type=module','-e',
        "import {readFileSync} from 'node:fs';const {kappa}=await import(process.argv[1]);console.log(kappa(readFileSync(0)))",
        sdk.as_uri()],input=source['prefix']).decode().strip()
    require((len(source['prefix']),digest)==prefix_authority(),'foreign prefix')
    members = {name:identity(source[name]) for name in sorted(source)}
    members['prefix'] = dict(bytes=len(source['prefix']),kappa=digest)
    return dict(members=members)


def unique(pairs):
    result = dict(pairs)
    require(len(result)==len(pairs),'duplicate receipt key')
    return result


def firmware_identity(directory, linked):
    # The backing volume can have a different boot prefix. Its length does
    # not constrain the replacement. Recover the latter from the independent
    # ELF and descriptor inspection, or read the rebuilt bytes directly.
    if linked:
        return identity((base/'image/kernel.elf').read_bytes())
    audit = json.loads((directory/'footprint.json').read_bytes(),object_pairs_hook=unique)
    end,page = audit['descriptorEnd'],audit['pageBytes']
    require(type(end) is int and end>0 and type(page) is int and page>0,
            'invalid image geometry')
    return dict(bytes=-(-end//page)*page,sha256=audit['firmware'])


def replay(receipt, directory, linked=False):
    source = pinned()
    trace = (directory/'candidate.log').read_text()
    firmware, = re.findall(r'^firmware (\w+)$',trace,re.M)
    (stamp,_), = re.findall(r'^boot (\w+) (\d+)$',trace,re.M)
    require(stamp in (firmware,(base/'checks/volume.sha256').read_text().strip()),'unbound volume')
    source['identity'] = stamp.encode()
    source['firmware.sha256'] = firmware.encode()
    require(set(receipt)=={'members'},'unknown launcher claim')
    members = receipt['members']
    require(all(type(entry.get('bytes')) is int for entry in members.values()),'noninteger extent')
    check_names(members,[*source,'prefix','firmware'])
    for name,value in source.items():
        require(identity(value)==members[name],'changed input '+name)
    require(members['firmware']['sha256']==firmware and
            members['firmware']==firmware_identity(directory,linked),'unbound firmware')
    size,digest = prefix_authority()
    require(members['prefix']==dict(bytes=size,kappa=digest),'unbound prefix')
    for changed in [list(members)[1:], [*members,'extra.py'], [*members,'__main__.py']]:
        try:
            check_names(changed,members)
        except ValueError:
            continue
        raise ValueError('accepted incomplete or ambiguous launcher')
    print('Verified',len(members),'launcher inputs against the candidate and the source inventory')


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('records',type=Path)
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--record',type=Path)
    group.add_argument('--linked',action='store_true',help='Check the exact rebuilt firmware bytes')
    group.add_argument('--admit',type=Path,help='Check the packaged candidate against the build before boot')
    args = parser.parse_args()
    destination = args.records/'launcher.json'
    if args.record or args.admit:
        result = record(args.record or args.admit)
        if args.record:
            replay(result,args.records,linked=True)
        with destination.open('x') as file:
            json.dump(result,file,indent=2)
            file.write('\n')
    else:
        replay(json.loads(destination.read_bytes(),object_pairs_hook=unique),args.records,args.linked)

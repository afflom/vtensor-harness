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
    pins=json.loads(source['provider.json'])
    for name,role in [('decoder.json','decoder'),('board.json','platform')]:
        require(sha256(source[name]).hexdigest()==pins[role+'Record'] and
                json.loads(source[name])['admission']['modelKappa']==pins[role],
                'foreign provider record')
    return source


def prefix_authority():
    size,digest = re.fullmatch(r'pub const SIZE:usize=(\d+);\npub const DIGEST:\[u8;32\]=(\[.*\]);\n',
                               (base/'src/origin.rs').read_text()).groups()
    return int(size),'blake3:'+bytes(json.loads(digest)).hex()



def references(sources):
    """Replay import instructions and literal archive reads from Python code.

    These are static operand occurrences. Import execution and reachability
    are distinct obligations. The single-volume launch excludes the split
    source linker and image export functions, as in modules().
    """
    import dis
    from types import CodeType

    def instructions(code):
        yield code
        for obj in code.co_consts:
            if isinstance(obj, CodeType):
                yield from instructions(obj)

    result={}
    for name,source in sources.items():
        if not name.endswith('.py'):
            continue
        occurrences=[]
        for block in instructions(compile(source,name,'exec',dont_inherit=True)):
            if name=='media.py' and block.co_name in ('seal','sources'):
                continue
            operations=list(dis.get_instructions(block))
            for i,item in enumerate(operations):
                if item.opname=='IMPORT_NAME':
                    child=item.argval+'.py'
                    if child not in sources:
                        require(item.argval.partition('.')[0] in sys.stdlib_module_names,
                                'undeclared import '+item.argval)
                        continue
                elif item.opname in ('LOAD_METHOD','LOAD_ATTR') and (
                        item.argval=='get_data' or (name=='__main__.py' and item.argval=='read')):
                    key=operations[i+1]
                    require(key.opname=='LOAD_CONST' and type(key.argval) is str,'nonliteral resource')
                    child=key.argval
                    require(child in sources,'unbound archive coordinate')
                else:
                    continue
                occurrences.append((item.positions.lineno,item.positions.col_offset,child))
        occurrences.sort(key=lambda x:x[:2])
        result[name]=[child for _,_,child in occurrences]
    return result



def physical_ranges(order,members):
    """Compute local extents without consulting ZIP offsets or data."""
    import zipfile
    offset=0
    layout=[]
    for name in order:
        size=members[name]['bytes']
        info=zipfile.ZipInfo(name)
        info.file_size=info.compress_size=size
        info.CRC=0  # CRC does not change header extent
        begin=offset+len(info.FileHeader())
        layout.append([name,offset,begin,begin+size])
        offset=begin+size
    return layout


def verify_wire(path,archive,layout):
    """Require one coordinate space for local records, central index and importer."""
    import struct
    import zipfile as z
    require(archive.namelist()==[row[0] for row in layout],'unissued physical package order')
    require(archive.start_dir==layout[-1][-1],'unaccounted archive extent')
    with path.open('rb') as raw:
        cursor=archive.start_dir
        for item,(name,offset,first,end) in zip(archive.infolist(),layout,strict=True):
            require(item.header_offset==offset and item.filename==item.orig_filename==name
                    and item.compress_type==z.ZIP_STORED and item.file_size==item.compress_size==end-first
                    and not (item.extra or item.comment or item.flag_bits),'indirect or ambiguous member')
            raw.seek(offset)
            require(raw.read(first-offset)==item.FileHeader(),'local and central header disagree')
            raw.seek(cursor)
            row=struct.unpack(z.structCentralDir,raw.read(z.sizeCentralDir))
            require(row[z._CD_SIGNATURE]==z.stringCentralDir
                    and row[z._CD_LOCAL_HEADER_OFFSET]==offset
                    and not row[z._CD_DISK_NUMBER_START] and not row[z._CD_EXTRA_FIELD_LENGTH]
                    and not row[z._CD_COMMENT_LENGTH]
                    and raw.read(row[z._CD_FILENAME_LENGTH])==name.encode('ascii'),'foreign directory coordinate')
            cursor=raw.tell()
        require(raw.read()==struct.pack(z.structEndArchive,z.stringEndArchive,0,0,
                    len(layout),len(layout),cursor-archive.start_dir,archive.start_dir,0),
                'unaccounted archive directory or trailer')


def projection(source,members):
    request=dict(root='__main__.py',uses=references(source),members=members)
    actual=json.loads(subprocess.check_output(['node',base/'system/package.mjs'],
                                              input=json.dumps(request).encode()))
    return dict(**request,**actual,layout=physical_ranges(actual['order'],members))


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
    from media import replacement
    with admitted(path.with_name('prism.img')) as volume:
        replacement(volume,firmware,source['firmware.sha256'].decode())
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
    result=projection(source,members)
    with ZipFile(path) as archive:
        verify_wire(path,archive,result['layout'])
    return result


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
    require(set(receipt)=={'members','uses','order','root','key','layout'},'unknown launcher claim')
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
    independent={name:identity(raw) for name,raw in source.items()}
    independent['firmware']=firmware_identity(directory,linked)
    independent['prefix']=dict(bytes=size,kappa=digest)
    observed=projection({**source,'firmware':None,'prefix':None},independent)
    require(json.dumps(observed,sort_keys=True)==json.dumps(receipt,sort_keys=True),
            'changed package dependency, order or address')
    return observed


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
        result=replay(json.loads(destination.read_bytes(),object_pairs_hook=unique),args.records,args.linked)
        print('Verified',len(result['members']),'launcher operands at',result['key'])

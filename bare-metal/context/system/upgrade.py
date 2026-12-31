"""Lower the launcher's imports and literal archive reads to a Prism package."""
import ast
import json
import os
import re
from hashlib import sha256
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_STORED
from zipimport import zipimporter

from media import BASE, admitted, replacement


def demand(folder):
    """Collect the static import closure of the sealed, single-volume launcher.

    Imports in the split-image and linker entry points are build inputs.
    The packaged entry admits only a regular, pinned volume.
    """
    root='__main__.py'
    source={}
    uses={}
    pending=[root]
    while pending:
        name=pending.pop()
        if name in source:
            continue
        raw=(folder/name).read_bytes()
        source[name]=raw
        tree=ast.parse(raw)
        if name=='media.py':
            tree.body=[n for n in tree.body if not isinstance(n,ast.FunctionDef)
                       or n.name not in ('sources','seal')]
        requests=[]
        archives=set()
        for node in ast.walk(tree):
            if isinstance(node,ast.withitem):
                call=node.context_expr
                if (isinstance(call,ast.Call) and isinstance(call.func,ast.Attribute)
                        and call.func.attr=='ZipFile' and isinstance(node.optional_vars,ast.Name)):
                    archives.add(node.optional_vars.id)
        for node in ast.walk(tree):
            if isinstance(node,(ast.Import,ast.ImportFrom)):
                if isinstance(node,ast.ImportFrom) and node.level:
                    raise ValueError('relative module outside the archive')
                imports=[node.module] if isinstance(node,ast.ImportFrom) else [x.name for x in node.names]
                for i,stem in enumerate(imports):
                    path=stem+'.py'
                    if stem.partition('.')[0] in sys.stdlib_module_names:
                        if (folder/path).exists():
                            raise ValueError('module shadows a host dependency')
                        continue
                    if not stem.isidentifier() or not (folder/path).is_file():
                        raise ValueError('unresolved launcher import '+stem)
                    requests.append((node.lineno,node.col_offset,i,path))
                    pending.append(path)
            if not isinstance(node,ast.Call):
                continue
            f=node.func
            if isinstance(f,ast.Name) and f.id in ('__import__','eval','exec'):
                raise ValueError('dynamic code outside launch contract')
            if not isinstance(f,ast.Attribute) or not isinstance(f.value,ast.Name):
                continue
            if (f.value.id,f.attr)==('__loader__','get_data') or (f.value.id in archives and f.attr=='read'):
                if (len(node.args)!=1 or node.keywords or not isinstance(node.args[0],ast.Constant)
                        or type(node.args[0].value)!=str):
                    raise ValueError('unresolved archive operand')
                requests.append((node.lineno,node.col_offset,0,node.args[0].value))
        uses[name]=[k for *_,k in sorted(requests)]
    return root,source,uses


def lower(source,root,uses):
    members={name:dict(bytes=len(raw),sha256=sha256(raw).hexdigest())
             for name,raw in source.items() if name!='prefix'}
    # The role is a checkpoint address established by the prefix compiler.
    harness=Path(os.environ.get('HARNESS',BASE/'../..')).resolve()
    sdk=harness/'node_modules/prism-code/src/blake3.mjs'
    digest=subprocess.check_output(['node','--input-type=module','-e',
        "import {readFileSync} from 'node:fs';const {kappa}=await import(process.argv[1]);console.log(kappa(readFileSync(0)))",
        sdk.as_uri()],input=source['prefix']).decode().strip()
    size,expected=re.fullmatch(r'pub const SIZE:usize=(\d+);\npub const DIGEST:\[u8;32\]=(\[.*\]);\n',
                               (BASE/'src/origin.rs').read_text()).groups()
    if (len(source['prefix']),digest)!=(int(size),'blake3:'+bytes(json.loads(expected)).hex()):
        raise ValueError('unbound checkpoint prefix')
    members['prefix']=dict(bytes=len(source['prefix']),kappa=digest)
    pins=json.loads(source['provider.json'])
    for key,role in [('platform','board.json'),('decoder','decoder.json')]:
        if (members[role]['sha256']!=pins[key+'Record'] or
                json.loads(source[role])['admission']['modelKappa']!=pins[key]):
            raise ValueError('changed provider binding '+role)
    request=dict(root=root,members=members,uses=uses)
    plan=json.loads(subprocess.check_output(['node',BASE/'system/package.mjs'],input=json.dumps(request).encode()))
    return plan


def publish(destination,source,order):
    # The candidate is private until every member agrees with both readers.
    with TemporaryDirectory(dir=destination.parent) as stage:
        path=Path(stage)/destination.name
        with ZipFile(path,'x') as z:
            for name in order:
                z.writestr(ZipInfo(name),source[name],compress_type=ZIP_STORED)
        loader=zipimporter(str(path.resolve()))
        with ZipFile(path) as z:
            if z.namelist()!=order or sorted(order)!=sorted(source):
                raise ValueError('unbound package order')
            for name,raw in source.items():
                if z.read(name)!=raw or loader.get_data(name)!=raw:
                    raise ValueError('changed package member '+name)
                if name.endswith('.py'):
                    code=loader.get_code(name[:-3])
                    if code!=compile(raw,code.co_filename,'exec',dont_inherit=True):
                        raise ValueError('unbound launch code '+name)
        os.link(path,destination)


def bundle(volume,destination):
    root,source,uses=demand(BASE/'system')
    firmware=(BASE/'image/kernel.elf').read_bytes()
    stamp=(BASE/'image/identity').read_text().strip()
    with admitted(volume) as current:
        replacement(current,firmware,stamp)
        source.update({'identity':current.stamp.encode(),'firmware':firmware,
                       'firmware.sha256':stamp.encode(),'prefix':(BASE/'.local/prefix.bin').read_bytes()})
        for coordinate in {child for group in uses.values() for child in group}-source.keys():
            if Path(coordinate).name!=coordinate or not coordinate.endswith('.json'):
                raise ValueError('unbound launcher resource')
            path,=[p for group in ('checks','system') if (p:=BASE/group/coordinate).is_file()]
            source[coordinate]=path.read_bytes()
        plan=lower(source,root,uses)
        publish(destination,source,plan['order'])
        print('volume',current.stamp,'firmware',stamp,'package',plan['key'])


if __name__=='__main__':
    bundle(Path(sys.argv[1]),Path(sys.argv[2]))

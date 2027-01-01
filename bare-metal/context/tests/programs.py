"""Regenerate every admitted diskless observation from a clean build root."""
import argparse
import os
from contextlib import contextmanager, nullcontext
from hashlib import sha256
import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from models import base, model
from placement import symbol



def check_entries(leases, entries):
    for acquire,retire in [('acquire','retire'),('alloc','dealloc')]:
        if entries == [acquire,retire] or (not leases and entries == [acquire]):
            return
    raise ValueError('incomplete heap evidence for the admitted lifetimes')


def ownership_demand(term):
    # Traverse admitted expressions separately from the typed plan.
    op, *args = term
    if op=='fold':
        return [kind for node in args for kind in ownership_demand(node)]
    if op in ('map','collect'):
        return [op]
    if op!='observe':
        raise ValueError('unresolved frame ownership')
    return []


def validate(directory):
    programs = json.loads((directory/'programs.json').read_bytes())
    images = json.loads((directory/'program-images.json').read_bytes())
    if set(images) != {row['program'] for row in programs['results']}:
        raise ValueError('incomplete observation coverage')
    for entry in programs['results']:
        image=images[entry['program']]
        if 'leases' in entry:
            check_entries(entry['leases'],image['ownership']['entries'])
        if (image['bytes'] <= 0 or image['stack'] <= 0 or image['bank'] <= image['stack']
                or len(bytes.fromhex(image['sha256'])) != sha256().digest_size):
            raise ValueError('invalid artifact receipt')
    return images


def configuration(image, data):
    """Check the admitted export independently of Python's ELF reader."""
    import re
    import struct
    field=model.PROFILE['frameUnit']['configuration']
    name=re.escape('.'+field['section'])
    symbol=re.escape(field['symbol'])
    width=struct.calcsize('<Q')  # AArch64 ELF64 usize
    listing=subprocess.check_output(['readelf','-W','-S','-l','-s',image],text=True)
    def verify(detail):
        sections=re.findall(r'^\s*\[\s*(\d+)\]\s+'+name+
            r'\s+PROGBITS\s+(\w+)\s+(\w+)\s+(\w+)\s+\w+\s+A\s+',detail,re.M)
        exports=re.findall(r'^\s*\d+:\s+(\w+)\s+(\d+)\s+OBJECT\s+GLOBAL\s+DEFAULT\s+(\d+)\s+'+
                           symbol+r'$',detail,re.M)
        (section,addr,offset,length),=sections
        (value,size,ndx),=exports
        at,start=int(offset,16),int(addr,16)
        if (int(length,16)!=width or int(size)!=width or ndx!=section or int(value,16)!=start
                or start%width or at+width>len(data)):
            raise ValueError('configuration export disagrees with its section')
        owners=[]
        for row in detail.splitlines():
            parts=row.split()
            if parts[:1]!=['LOAD']:
                continue
            pos,virtual,physical,occupied,memory=map(lambda x:int(x,16),parts[1:6])
            if virtual<start+width and start<virtual+memory:
                owners.append((virtual==physical and start>=virtual and
                    start-virtual==at-pos and at+width<=pos+occupied and
                    start+width<=virtual+memory and parts[6:-1]==['R']))
        if owners!=[True]:
            raise ValueError('configuration is not a unique read-only load')
        if int.from_bytes(data[at:at+width],'little')!=model.config_size(image):
            raise ValueError('loader saw a different configuration')
    verify(listing)
    for name in (field['symbol'],'.'+field['section']):
        try:
            verify(listing.replace(name,'unbound'))
        except ValueError:
            continue
        raise ValueError('unbound configuration accepted')

def identify(image):
    bank,stack = symbol(image)
    data = image.read_bytes()
    configuration(image,data)
    from processor import frame
    from partition import audit
    # Audit the actual image. Common source does not establish that the
    # linker preserved the authority barrier or recursive frames.
    linked=audit(image)
    proof=json.dumps(linked,sort_keys=True,separators=(',',':')).encode()
    ownership=dict(firmware=linked['firmware'],proof=sha256(proof).hexdigest(),
                   stack=linked['stack'])
    ownership['entries']=sorted(linked['regions'])
    return dict(sha256=sha256(data).hexdigest(),bytes=len(data),bank=bank,stack=stack,
                processor=frame(data,(bank,stack)),ownership=ownership)


@contextmanager
def capture(output):
    previous=os.environ.get('LLD_REPRODUCE')
    try:
        os.environ['LLD_REPRODUCE']=str(output)
        yield
    finally:
        if previous is None:
            del os.environ['LLD_REPRODUCE']
        else:
            os.environ['LLD_REPRODUCE']=previous


def build(directory,*,root=None,visit=None):
    programs = json.loads((directory/'programs.json').read_bytes())
    bindings = {p.read_text().strip():p.with_suffix('.json') for p in (base/'examples').glob('*.kappa')}
    observed = {}
    for entry in programs['results']:
        address = entry['model']
        path = bindings[address]
        execution = json.loads(path.read_bytes())['admission']['prismModel']['facets']['desiredState']['execution']
        key = execution['capability'],entry['workload'],entry['observation']
        with TemporaryDirectory(dir=root) as temp:
            image = Path(temp)/'observation.elf'
            archive=Path(temp).resolve()/'objects.tar'
            with capture(archive) if visit else nullcontext():
                model.build(image,observation=key,model=(path,address))
            data = image.read_bytes()
            if programs['platform'].encode() not in data or entry['program'].encode() not in data:
                raise ValueError(('omitted executable address',key))
            if entry['program'] in observed:
                raise ValueError(('repeated executable address',key))
            receipt = identify(image)
            if (directory/'indirect.json').exists():
                from indirect import verify_linked
                verify_linked(directory, entry['program'], data, receipt)
            obligations=ownership_demand(execution['frame']['result'])
            if obligations!=[lease['owner'] for lease in entry['leases']]:
                raise ValueError('unbound frame lifetime')
            check_entries(obligations,receipt['ownership']['entries'])
            for acquisition in (['acquire'], ['alloc']) if obligations else ():
                try:
                    check_entries(obligations,acquisition)
                except ValueError:
                    pass
                else:
                    raise ValueError('missing release accepted')
            if visit is not None:
                visit(entry['program'], image, archive)
            observed[entry['program']] = receipt
    return observed


def qualify(directory,previous,candidate):
    # Select the control by firmware provenance. Never choose a baseline
    # from arrival order, the active program, or the newest file.
    pair = json.loads((directory/'result.json').read_bytes())
    prior, = [file.parent for file in (base/'checks').glob('*/result.json')
              if json.loads(file.read_bytes())['candidate']['firmware']==pair['previous']['firmware']]
    with (directory/'programs.json').open('xb') as receipt:
        subprocess.run(['node','tests/frames.mjs'],cwd=base,stdout=receipt,check=True)
    images = build(directory)
    with (directory/'program-images.json').open('x') as f:
        print(json.dumps(images,indent=2),file=f)
    if images != validate(directory):
        raise ValueError('inconsistent program receipts')
    launch = json.loads((directory/'diskless.json').read_bytes())['launch']
    ram = launch[launch.index('-m')+1].removesuffix('M')
    def run(name,*args):
        subprocess.run([sys.executable,'-B',base/'tests'/name,*args],cwd=base,check=True)
    run('bank_guest.py',directory,candidate)
    run('standalone.py',directory,'--run')
    run('cursor.py',directory,'--run')
    run('frame_pressure.py',directory,'--run',ram)
    run('streaming.py',prior,directory,'--images',previous,candidate)
    run('workloads.py',ram,directory/'programs.json')


if __name__ == '__main__':
    from series import current
    p = argparse.ArgumentParser(description=__doc__)
    mode = p.add_mutually_exclusive_group()
    mode.add_argument('--images',type=Path)
    mode.add_argument('--record',type=Path,nargs=3,metavar=('DIRECTORY','CONTROL_ELF','CANDIDATE_ELF'))
    args = p.parse_args()
    if args.images:
        print(json.dumps(build(args.images)))
    elif args.record:
        qualify(*(path.resolve() for path in args.record))
    else:
        folder = current()
        images = build(folder)
        if images != validate(folder):
            raise ValueError('different linked diskless observation')
        nested=build(folder,root=base)
        if nested!=images:
            raise ValueError('checkout-relative staging changed the linked artifacts')
        print('Verified',len(images),'linked diskless observation images inside and outside the checkout')

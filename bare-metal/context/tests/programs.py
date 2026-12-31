"""Regenerate every admitted diskless observation from a clean build root."""
import argparse
from hashlib import sha256
import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from models import base, model
from placement import symbol



def validate(directory):
    programs = json.loads((directory/'programs.json').read_bytes())
    images = json.loads((directory/'program-images.json').read_bytes())
    if set(images) != {row['program'] for row in programs['results']}:
        raise ValueError('incomplete observation coverage')
    for image in images.values():
        if (image['bytes'] <= 0 or image['stack'] <= 0 or image['bank'] <= image['stack']
                or len(bytes.fromhex(image['sha256'])) != sha256().digest_size):
            raise ValueError('invalid artifact receipt')
    return images


def identify(image):
    bank,stack = symbol(image)
    data = image.read_bytes()
    from processor import frame
    from partition import audit
    # Audit the actual image. Common source does not establish that the
    # linker preserved the authority barrier or recursive frames.
    linked=audit(image)
    proof=json.dumps(linked,sort_keys=True,separators=(',',':')).encode()
    ownership=dict(firmware=linked['firmware'],proof=sha256(proof).hexdigest(),
                   stack=linked['stack'])
    return dict(sha256=sha256(data).hexdigest(),bytes=len(data),bank=bank,stack=stack,
                processor=frame(data,(bank,stack)),ownership=ownership)


def build(directory):
    programs = json.loads((directory/'programs.json').read_bytes())
    bindings = {p.read_text().strip():p.with_suffix('.json') for p in (base/'examples').glob('*.kappa')}
    observed = {}
    for entry in programs['results']:
        address = entry['model']
        path = bindings[address]
        execution = json.loads(path.read_bytes())['admission']['prismModel']['facets']['desiredState']['execution']
        key = execution['capability'],entry['workload'],entry['observation']
        with TemporaryDirectory() as temp:
            image = Path(temp)/'observation.elf'
            model.build(image,observation=key,model=(path,address))
            data = image.read_bytes()
            if programs['platform'].encode() not in data or entry['program'].encode() not in data:
                raise ValueError(('omitted executable address',key))
            if entry['program'] in observed:
                raise ValueError(('repeated executable address',key))
            observed[entry['program']] = identify(image)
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
        print('Verified',len(images),'linked diskless observation images')

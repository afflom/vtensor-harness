"""Rebind the same observations to an independent processor grant."""
from pathlib import Path
import argparse
from hashlib import sha256
import json
import os
import shutil
import subprocess
import sys
import tempfile

from placement import check, ownership
from series import base,current


def compare(root,alternate):
    admission=json.loads((root/'scratch.json').read_bytes())['admission']
    pinned=admission['modelKappa']
    observations='observations' in admission['prismModel']['facets']['desiredState']['execution']
    normal=json.loads((root/'programs.json').read_bytes())
    other=alternate['programs']
    if normal['platform']==pinned or other['platform']!=pinned:
        raise ValueError('missing processor change')
    def roles(row):
        return row['model'],row['workload'],row['observation']
    linked=json.loads((root/'program-images.json').read_bytes())
    programs={row['program'] for row in other['results']}
    if len(programs)!=len(other['results']) or set(alternate['images'])!=programs:
        raise ValueError('incomplete detached coverage')
    corresponding={}
    for a,b in zip(sorted(normal['results'],key=roles),sorted(other['results'],key=roles),strict=True):
        if (a['program']==b['program'] or {k:v for k,v in a.items() if k!='program'}!=
                {k:v for k,v in b.items() if k!='program'}):
            raise ValueError('altered operand, computation or transport')
        original=linked[a['program']]
        image=alternate['images'][b['program']]
        corresponding[a['program']]=b['program']
        if (image['bank']<=image['stack'] or min(image['bytes'],image['stack'])<=0
                or len(bytes.fromhex(image['sha256']))!=sha256().digest_size):
            raise ValueError('invalid detached image')
        if observations:
            first=original['processor']['functions']
            second=image['processor']['functions']
            if set(first)!=set(second):
                raise ValueError('different physical operation set')
            for fn in ('prism_listen','prism_signal','reset','prism_worker_boot'):
                if first[fn]==second[fn]:
                    raise ValueError(('physical assignment did not reach the executable',fn))
            for fn in ('prism_dma','prism_ticks','prism_frequency','prism_complete','prism_claim'):
                if first[fn]!=second[fn]:
                    raise ValueError(('independent physical operation changed',fn))
        if original['sha256']==image['sha256']:
            raise ValueError('same binary across different board identities')
    normal_boot=json.loads((root/'diskless.json').read_bytes())
    trial=alternate['boot']
    original,=[s.split()[1] for s in normal_boot['events'] if s.startswith('PROGRAM ')]
    expected=corresponding[original]
    grant=alternate['images'][expected]
    check('\n'.join(trial['events']),(grant['bank'],grant['stack']))
    evidence=lambda r:[s for s in r['events'] if s.startswith(('TEAM cpus ','EXTENT ','VALUES ','DONE '))]
    addresses=[s.split()[1] for s in trial['events'] if s.startswith('PROGRAM ')]
    if (trial['sha256']==normal_boot['sha256'] or trial['launch']!=normal_boot['launch']
            or 'PLATFORM '+pinned not in trial['events'] or evidence(trial)!=evidence(normal_boot)
            or addresses!=[expected] or trial['bytes']<=0 or len(bytes.fromhex(trial['sha256']))!=sha256().digest_size):
        raise ValueError('different boot grant or results')
    if observations:
        events=(root/'notifications.log').read_text().splitlines()
        if events[:2]!=['Refused missing timer, undersized distributor, misaligned and empty redistributor',
                        'Verified independent device and worker notifications']:
            raise ValueError('unverified notification ownership')
        cases=[json.loads(row) for row in events[2:]]
        if 'claims' in admission['prismModel']['facets']['desiredState']['execution']:
            expected=ownership(normal_boot['events'],active=False)
            if ownership(trial['events'],active=False)!=expected or any(
                    tuple(case['ownership'])!=expected for case in cases):
                raise ValueError('processor assignment changed ownership storage')
        workers=int(trial['launch'][trial['launch'].index('-smp')+1])
        if [c['cpus'] for c in cases]!=list(dict.fromkeys([workers,1])):
            raise ValueError('missing processor domain')
        for case in cases:
            if (case['results']!=cases[0]['results'] or not case['results'] or
                case['shutdown']!=f"DONE requests {len(case['results'])} state Cold" or
                len(case['engaged'])!=len(case['results']) or not all(1<=v<=case['cpus'] for v in case['engaged'])):
                raise ValueError('inconsistent notification trace')
    print('Verified',len(other['results']),'unchanged computation and transport bodies across two physical admissions')


harness=Path(os.environ.get("HARNESS",base.parent.parent)).resolve()

def run(root,*,boot_guest=True):
    # Use only the release sources and a detached receipt. Build in a fresh
    # directory so neither a compiler pin nor a generated input can leak.
    with tempfile.TemporaryDirectory() as tmp:
        # Preserve the workspace-relative import boundary. Share only
        # the compiler sources, never an existing guest build directory.
        (Path(tmp)/'prism').symlink_to(harness/'prism',target_is_directory=True)
        intent = Path('src/prism/intent.mjs')
        (Path(tmp)/intent.parent).mkdir(parents=True)
        (Path(tmp)/intent).symlink_to(harness/intent)
        dest=Path(tmp)/'bare-metal'/'context'
        dest.mkdir(parents=True)
        for tree in ('../src','../inputs','system','src','examples','tests'):
            shutil.copytree(base/tree,dest/tree,ignore=shutil.ignore_patterns('__pycache__'))
        (dest/'checks').mkdir()
        shutil.copyfile(base/'checks/generated.json',dest/'checks/generated.json')
        sysroot=base.parent/'.local/sysroot'
        if sysroot.exists():
            (dest.parent/'.local').mkdir()
            (dest.parent/'.local/sysroot').symlink_to(sysroot.resolve())
        record=(root/'scratch.json').read_bytes()
        pins=json.loads((base/'checks/provider.json').read_bytes())
        pins.update(platformRecord=sha256(record).hexdigest(),platform=json.loads(record)['admission']['modelKappa'])
        (dest/'system/board.json').write_bytes(record)
        (dest/'checks/provider.json').write_text(json.dumps(pins))
        env=dict(os.environ,HARNESS=str(harness))
        def invoke(*args):
            return subprocess.check_output(args,cwd=dest,env=env)
        def script(name,*args):
            return invoke(sys.executable,'-B','tests/'+name+'.py',*args)
        programs=invoke('node','tests/frames.mjs')
        (dest/'programs.json').write_bytes(programs)
        # Rebuild all the images without needing QEMU for the offline check.
        images=script('programs','--images',dest)
        (dest/'program-images.json').write_bytes(images)
        if not boot_guest:
            return json.loads(programs),json.loads(images)
        boot=json.loads(script('diskless','trial.elf'))
        launch=boot['launch']
        ram=launch[launch.index('-m')+1].removesuffix('M')
        script('workloads',ram,dest/'programs.json')
        # Check a foreign interrupt arriving while the CPU waits for a
        # private wakeup, then compare both multi- and single-core trials.
        observed=script('models',ram)
        primary=subprocess.check_output([sys.executable,'-B','tests/models.py',ram],cwd=base,env=env)
        if primary!=observed:
            raise ValueError('different device acknowledgement or worker results')
        (root/'notifications.log').write_bytes(primary)
        return dict(programs=json.loads(programs),images=json.loads(images),boot=boot)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path,nargs='?')
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--run',action='store_true')
    mode.add_argument('--rebuild',action='store_true')
    args=parser.parse_args()
    root=args.directory.resolve() if args.directory else current()
    subprocess.run(['node','tests/processor.mjs',root/'scratch.json'],cwd=base,check=True,
                   env=dict(os.environ,HARNESS=str(harness)))
    path=root/'registers.json'
    if args.run:
        record=run(root)
        compare(root,record)
        with path.open('x') as f:
            print(json.dumps(record,indent=2),file=f)
    saved=json.loads(path.read_bytes())
    compare(root,saved)
    if args.rebuild and run(root,boot_guest=False)!=(saved['programs'],saved['images']):
        raise ValueError('detached program or ELF differs from admitted comparison')

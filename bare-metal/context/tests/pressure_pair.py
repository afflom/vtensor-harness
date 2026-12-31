"""Run both firmware orders at the same private grant. Replay from public traces."""
import json
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

from continuity import validate_schedule
from settlement import account as settlement
from costs import account, require


def compare(directory, versions=()):
    pair = json.loads((directory/'result.json').read_bytes())
    footprint = json.loads((directory/'footprint.json').read_bytes())
    page = footprint['pageBytes']
    mapping = json.loads((directory/'readiness.json').read_bytes())
    board = json.loads(Path('system/board.json').read_bytes())
    origin = board['admission']['prismModel']['facets']['desiredState']['execution']['memory']['ram']
    require(page==mapping['pageBytes'],'unbound page geometry')
    benchmark = (directory/'pressure.log').read_text()
    control, = [p.parent for p in Path('checks').glob('*/result.json')
                if json.loads(p.read_bytes())['candidate']['firmware']==pair['previous']['firmware']]
    references={'previous':control,'candidate':directory}
    folder = directory/'lease'
    if versions:
        folder.mkdir()
    sequence = 0
    for order in (('previous','candidate'),('candidate','previous')):
        for role in order:
            label = f'{sequence}-{role}'
            target = folder/(label+'.log')
            if versions:
                # Both executables consume the exact observed pressure grant.
                # Re-deriving it separately can round to different capacities.
                source = dict(zip(('previous','candidate'),versions,strict=True))[role].resolve()
                with TemporaryDirectory() as tmp:
                    root = Path(tmp)
                    (root/'board.log').write_bytes((references[role]/'board.log').read_bytes())
                    subprocess.run([sys.executable,'-B','tests/pressure.py',tmp,
                                    '--launcher',source/'prism-board-chat.pyz',
                                    '--matched',directory/'pressure.log'],check=True)
                    lines = (root/'pressure.log').read_text().splitlines()
                    end, = [i for i,e in enumerate(lines) if e.startswith('DONE ')]
                    target.write_text('\n'.join(lines[:end+1])+'\n')
            text = target.read_text()
            require(text.startswith('firmware '+pair[role]['firmware']+'\n') and
                    text.endswith('DONE requests 3 state Cold\n'),'unbound guest')
            require(len(settlement(text,mapping,origin))==3,'unsettled leases')
            reference = json.loads((references[role]/'result.json').read_bytes())
            require(re.findall(r'^PLATFORM (.+)$',text,re.M)==[reference['platform']],'unbound platform')
            for prefix in ('PHYSICAL ', 'image ', 'TEAM cpus ', 'prediction ', 'CONTINUATION '):
                def rows(trace):
                    return [line for line in trace.splitlines() if line.startswith(prefix)]
                require(rows(text)==rows(benchmark) and rows(text),'different '+prefix)
            totals = []
            for index,request in enumerate(text.split('CONTINUATION reused ')[1:]):
                ticks, = re.findall(r'^TIME ticks (\d+) ',request,re.M)
                counts, = re.findall(r'^EXTENTS reads (\d+) verified (\d+) ',request,re.M)
                reads,verified = map(int,counts)
                validate_schedule(request,reads,verified)
                require((reads==verified==0) if index==1 else (verified>=reads>0),'incorrect replay')
                if index==1:
                    require('REDUCTION scores 0 ticks 0' in request,'recomputed scores')
                else:
                    work = account(request,page)
                    require(work['scores']==pair[role]['scoresPerReadout'],'readout coverage')
                totals.append((int(ticks),reads,verified*page))
            require(len(totals)==3,'wrong demand count')
            sequence += 1
            print(label,'ticks, reads, verified bytes',*totals)


if __name__=='__main__':
    folder,*versions = map(Path,sys.argv[1:])
    if len(versions) not in (0,2):
        raise ValueError('expected evidence [control candidate]')
    compare(folder,versions)

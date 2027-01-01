"""Extend a live qualification to the previous release's full measured trajectory."""
from pathlib import Path
import argparse
import json
import subprocess
import sys
import tempfile

base = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('previous',type=Path)
parser.add_argument('candidate',type=Path)
parser.add_argument('records',type=Path)
args = parser.parse_args()
records = args.records.resolve()
if (records/'stream').exists():
    raise ValueError('use a fresh short qualification')

def run(script,*arguments):
    return subprocess.check_output([sys.executable,'-B',base/'tests'/script,*arguments],cwd=base)

short = run('qualification.py',records)
if short != (records/'result.json').read_bytes():
    raise ValueError('inconsistent initial result')
pair = json.loads(short)
matches = []
for record in (base/'checks').glob('*/result.json'):
    trial = json.loads(record.read_bytes())
    if trial['candidate']['firmware']==pair['previous']['firmware']:
        matches.append((trial,record.parent))
(previous,prior), = matches
# Reject a mixed control bundle before spending a full trajectory on it.
from streaming import authenticated
control = args.previous.resolve().with_name('prism-linear.elf')
authenticated(control,json.loads((prior/'diskless.json').read_bytes()))
baseline = previous['stream']['candidate']
if baseline['privateBytes'] % (1 << 20):
    raise ValueError('inexpressible RAM size')
with tempfile.TemporaryDirectory() as tmp:
    message = run('continuation.py',args.previous.resolve(),args.candidate.resolve(),tmp,
                  (base/'checks/shared/raw.txt').read_text().rstrip('\n'),
                  '--tokens',str(len(baseline['scoreDigests'])),
                  '--ram',str(baseline['privateBytes'] >> 20))
    sys.stdout.buffer.write(message)
    run('receipts.py',tmp,records/'stream','--stream')
report = run('qualification.py',records)
stream = json.loads(report)['stream']['previous']
for field in ('firmware','privateBytes','sharedBytes','cpus','guestTicksPerSecond',
              'scoresPerReadout','scoreDigests','streamedBlocks'):
    if stream[field]!=baseline[field]:
        raise ValueError(('changed control trajectory',field))
(records/'carriers.json').write_bytes(subprocess.check_output(
    ['node','tests/carriers.mjs','--evidence','--linked'],cwd=base))
mapping = run('readiness.py','--records',records,'--linked')
inspection = run('instructions.py','--previous',args.previous.resolve())
if json.loads(inspection)['firmware'] != stream['firmware']:
    raise ValueError('control audit differs from the replayed image')
(records/'control-instructions.json').write_bytes(inspection)
(records/'planning.json').write_bytes(subprocess.check_output(['node','tests/planning.mjs'],cwd=base))
(records/'processor.json').write_bytes(run('processor.py'))
(records/'control.json').write_bytes(run('processor.py','--control'))
(records/'dispatch.json').write_bytes(run('dispatch.py'))
(records/'dma.json').write_bytes(run('dma.py'))
(records/'partition.json').write_bytes(run('partition.py'))
instructions = run('instructions.py')
machine = json.loads(instructions)
if machine['firmware'] != pair['candidate']['firmware'] or machine['decoder'] != pair['decoder']:
    raise ValueError('compared image differs from the linked image')
(records/'instructions.json').write_bytes(instructions)
(records/'alphabet.json').write_bytes(run('alphabet.py'))
residues = subprocess.check_output(['node','tests/residue-plan.mjs','--linked'],cwd=base)
widening = run('residue_isa.py')
if (json.loads(residues)['decoder'] != pair['decoder']
        or json.loads(widening)['firmware'] != machine['firmware']):
    raise ValueError('wrong residue evidence for trial')
(records/'residues.json').write_bytes(residues)
(records/'residue-isa.json').write_bytes(widening)
prior = run('residue_isa.py',args.previous.resolve())
if json.loads(prior)['firmware'] != stream['firmware']:
    raise ValueError('wrong control residue evidence')
(records/'control-residue-isa.json').write_bytes(prior)
(records/'readiness.json').write_bytes(mapping)
(records/'result.json').write_bytes(report)
# Reproduce the standalone image on this host. Core scheduling can differ
# between trials, so compare the actual ELFs and their numerical observations.
with tempfile.TemporaryDirectory() as tmp:
    paths = [Path(tmp)/name for name in ('first.elf','second.elf')]
    runs = [run('diskless.py', path) for path in paths]
    if paths[0].read_bytes() != paths[1].read_bytes():
        raise ValueError('standalone boot image changed')
    observations = [json.loads(record) for record in runs]
    for key in ('sha256','bytes','launch'):
        if observations[0][key] != observations[1][key]:
            raise ValueError(('standalone boot changed', key))
    def outputs(record):
        return [event for event in record['events'] if event.startswith(('BOOT ', 'PLATFORM ', 'PROGRAM ', 'OWNERSHIP lines ', 'EXTENT ', 'VALUES ', 'DONE '))]
    if outputs(observations[0]) != outputs(observations[1]):
        raise ValueError('standalone observations changed')
    (records/'diskless.json').write_bytes(runs[0])
    sys.stdout.buffer.write(run('programs.py','--record',records,control,paths[0]))
    sys.stdout.buffer.write(run('registers.py',records,'--run'))
    with args.candidate.resolve().with_name('prism-linear.elf').open('xb') as artifact:
        artifact.write(paths[0].read_bytes())
(records/'footprint.json').write_bytes(run('footprint.py'))
run('placement.py', records, '--linked')
# Retain both observations even when launch order reverses the apparent gain.
sys.stdout.buffer.write(run('reverse.py',args.previous.resolve(),args.candidate.resolve(),records))
sys.stdout.buffer.write(run('residues.py',records,base/'system/decoder.json'))

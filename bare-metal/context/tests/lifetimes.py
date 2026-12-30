"""Two complete QEMU lifetimes share one sealed projection image."""
import argparse
from pathlib import Path
import re
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('directory', type=Path)
parser.add_argument('--check-only', action='store_true')
args = parser.parse_args()
dest = args.directory
log = dest / 'boots.log'
if not args.check_only:
    prompt = (root/'checks/shared/raw.txt').read_text().strip()
    ram = (root/'checks/ram.mib').read_text().strip()
    with log.open('xb') as trace, log.with_suffix('.out').open('xb') as output:
        subprocess.run([sys.executable,'-B',str(dest/'prism-board-chat.pyz'),'--trace',
                        '--ram',ram,'--raw','--tokens','1',prompt,'/reboot',prompt,'/quit'],
                       check=True, stdout=output, stderr=trace)
s = log.read_text()
seal, = re.findall(r'^SEALED (\w+) pages (\d+) bytes (\d+) prepare_seconds ',s,re.M)
key, pages, size = seal
boots = re.split(r'^ATTACH ',s,flags=re.M)[1:]
assert len(boots)==2 and int(pages)>0 and int(size)>0
assert 'FAIL' not in s and 'REJECT' not in s
scores = []
for boot in boots:
    assert boot.startswith(f'{key} pages {pages}\n')
    assert boot.count('DONE requests 1 state Cold')==1 and boot.count('boot_seconds ')==1
    assert 'CONTINUATION reused 0 added ' in boot
    result, = re.findall(r'^prediction (.+)$',boot,re.M)
    score_count, = re.findall(r' scores (\d+) blake3:',result)
    assert f'REDUCTION scores {score_count} ticks ' in boot
    workers, = re.findall(r'^TEAM joined (\d+) worker_batches ',boot,re.M)
    assert f'TEAM offline {int(workers)-1}\n' in boot
    scores.append(result)
    receipt, = re.findall(r'^INTEGRITY sealed_pages (\d+) checked_pages (\d+)$',boot,re.M)
    verified, = re.findall(r'^EXTENTS reads \d+ verified (\d+) ',boot,re.M)
    assert receipt[0]==pages and receipt[1]==verified
    physical, = re.findall(r'^PHYSICAL ram_bytes (\d+) rom_bytes (\d+) rom_base (\d+)$',boot,re.M)
    assert int(physical[0])>0 and physical[1]==size
    assert f'RESIDENCY shared_pages {pages} shared_fills 0 ' in boot
    mapped, = re.findall(r'^SOURCE mapped_bytes (\d+) raw_bytes ',boot,re.M)
    assert int(mapped)>0 and boot.count('disk weights sectors ')==1
assert scores[0]==scores[1]
print('Two independent boots, identical full score digest, one sealed directory',key, pages,'pages')

"""Compare actual successors of the same persisted conversation on two builds."""
import hashlib
import json
import mmap
from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'system'))
from volume import FOOTER, MAGIC, aligned


def need(ok, message):
    if not ok:
        raise ValueError(message)


def inspect(base, name, *, representative=None):
    trace = (base/(name+'.log')).read_text()
    def one(pattern):
        item, = re.findall('^'+pattern,trace,re.M)
        return item
    need('DONE requests 1 state Cold' in trace and 'FAIL ' not in trace,'incomplete conversation')
    before, added = map(int,one(r'TURN reused (\d+) added (\d+) budget 1$'))
    pos, token, size, scores = one(r'prediction (\d+) token (\d+) scores (\d+) (blake3:\w+) ')
    current = before + added
    need(int(pos)+1 == current and int(size)==int(one(r'Prism .* vocab (\d+)')), 'incomplete readout')
    cursor = before
    for a,b in re.findall(r'^frontier (\d+)\.\.(\d+) ',trace,re.M):
        need(int(a)==cursor<int(b),'replayed or skipped prefix')
        cursor = int(b)
    need(cursor==current,'incomplete causal frontier')
    producer = one(r'SURFACE (\w+) ')
    contract = one(r'CONTRACT (\w+)$')
    with (base/(name+'.ctx')).open('rb') as file, mmap.mmap(file.fileno(),0,access=mmap.ACCESS_READ) as disk:
        tag, offset, length, digest = FOOTER.unpack(disk[-FOOTER.size:])
        need(tag==MAGIC and offset+aligned(length)+FOOTER.size==len(disk),'incorrect checkpoint geometry')
        need(one(r'CHECKPOINT (.+)$')==f'{offset} {length} {digest.hex()}','unbound root')
        need(disk[offset:offset+64].hex()==contract+producer,'wrong state provenance')
        # Compare a canonical record only after checking its actual raw
        # contract and origin. Never modify the source or its root.
        witness=hashlib.sha256()
        witness.update(memoryview(disk)[:offset])
        if representative is None:
            witness.update(memoryview(disk)[offset:offset+32])
        else:
            need(contract in representative,'unproved continuation')
            witness.update(bytes.fromhex(representative[contract]))
        witness.update(memoryview(disk)[offset+64:-len(digest)])
    return dict(firmware=one(r'firmware (\w+)'),surface=producer,contract=contract,
                decoder=one(r'DECODER (\S+)'),model=one(r'image (\S+)'),
                provider=one(r'PHYSICAL (.+)'),cpus=int(one(r'TEAM cpus (\d+)')),
                restored=one(r'PRODUCER (\w+)') if name!='chat' else None,
                reused=before,added=added,positions=current,token=int(token),scores=int(size),
                scoreDigest=scores,successorSha256=witness.hexdigest(),
                visible=(base/(name+'.out')).read_text(),firstSeconds=float(one(r'first_seconds (\S+)')),
                receivedBytes=int(one(r'HISTORY .* received (\d+) ')))


def compare(rows):
    source,control,next_build = rows
    for row in rows:
        for key in ['contract','model','provider','cpus','scores']:
            need(row[key]==source[key],'different '+key)
        need(row['visible'].strip(),'missing output')
    for row in (control,next_build):
        need(row['restored']==source['surface'] and row['reused']==source['positions'],'wrong predecessor')
    for key in ('firmware','surface','decoder'):
        need(source[key]==control[key]!=next_build[key],'missing implementation change')
    for key in ('added','positions','token','scoreDigest','successorSha256','visible','receivedBytes'):
        need(control[key]==next_build[key],'different '+key)


if __name__=='__main__':
    if len(sys.argv)==2:
        rows=json.loads(Path(sys.argv[1]).read_text())
    else:
        writer,reader=map(Path,sys.argv[1:])
        rows=[inspect(writer,'chat'),inspect(writer,'control'),inspect(reader,'restored')]
    compare(rows)
    print(json.dumps(rows,indent=2))

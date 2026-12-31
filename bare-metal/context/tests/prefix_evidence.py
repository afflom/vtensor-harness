"""Compare two independently created context files without authorizing a restore."""
import hashlib
import json
import mmap
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'system'))
from volume import FOOTER, MAGIC, aligned


def read(folder, tag, path):
    trace = (folder/(tag+'.log')).read_text()

    def field(key):
        value, = re.findall('^'+key+r' (\S+)', trace, re.M)
        return bytes.fromhex(value)

    with path.open('rb') as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as data:
        magic, start, size, digest = FOOTER.unpack(data[-FOOTER.size:])
        if magic != MAGIC or start+aligned(size)+FOOTER.size != len(data):
            raise ValueError('wrong continuation geometry')
        record = field('CONTRACT') + field('SURFACE')
        if len(record) >= size or data[start:start+len(record)] != record:
            raise ValueError('wrong producer or execution contract')
        checkpoint, = re.findall(r'^CHECKPOINT (.+)$', (folder/'save.log').read_text(), re.M)
        if checkpoint != f'{start} {size} {digest.hex()}':
            raise ValueError('different prefix checkpoint')
        body = hashlib.sha256()
        body.update(memoryview(data)[:start])
        body.update(memoryview(data)[start+len(record):-len(digest)])
        return dict(offset=start, length=size, bytes=len(data)-len(record)-len(digest),
                    bodySha256=body.hexdigest(), fileSha256=hashlib.sha256(data).hexdigest())


if __name__ == '__main__':
    previous, candidate, writer, reader = map(Path, sys.argv[1:])
    first = read(previous,'candidate',writer)
    second = read(candidate,'candidate',reader)
    for key in ('offset','length','bytes','bodySha256'):
        if first[key] != second[key]:
            raise ValueError('different observed state at '+key)
    print(json.dumps(dict(previous=first,candidate=second), indent=2))

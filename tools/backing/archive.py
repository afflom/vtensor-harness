"""Stream a standard PAX archive. Only the compiled operand extent is readable."""
import hashlib
import json
import os
from pathlib import Path
import stat
import sys
import tarfile


class Projection:
    def __init__(self, source, start, end, size):
        info = os.fstat(source.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_size != size or not 0 <= start < end <= size:
            raise ValueError('Wrong image extent')
        self.start, self.end = start, end
        self.pos = 0
        self.digest = hashlib.sha256()
        self.source = source
        source.seek(start)

    def read(self, length):
        left = self.pos
        self.pos += length
        lo, hi = max(left, self.start), min(self.pos, self.end)
        if lo >= hi:
            return bytes(length)
        data = self.source.read(hi - lo)
        if len(data) != hi - lo:
            raise EOFError('Short operand read')
        self.digest.update(data)
        return bytes(lo - left) + data + bytes(self.pos - hi)


class Sink:
    def __init__(self, dest):
        self.dest = dest
        self.digest = hashlib.sha256()
        self.size = 0

    def write(self, data):
        written = self.dest.write(data)
        if written != len(data):
            raise IOError('Incomplete archive')
        self.digest.update(data)
        self.size += written
        return written

    def tell(self):
        return self.size


def emit(plan, root, image, dest):
    view = Projection(image, plan['start'], plan['end'], plan['size'])
    sink = Sink(dest)
    # Plain tar with PAX large-file records. A sequential sink needs no seek.
    with tarfile.open(mode='w', fileobj=sink, format=tarfile.PAX_FORMAT) as out:
        for path in sorted(root.rglob('*')):
            if path.is_symlink():
                raise ValueError('Unexpected link')
            if path.is_dir():
                continue
            entry = tarfile.TarInfo(path.relative_to(root).as_posix())
            entry.size = path.stat().st_size
            with path.open('rb') as payload:
                out.addfile(entry, payload)
        entry = tarfile.TarInfo('model/prism.img')
        entry.size = plan['size']
        out.addfile(entry, view)
        if view.pos != entry.size or view.digest.hexdigest() != plan['sha256']:
            raise ValueError('Operand stream digest mismatch')
    dest.flush()
    return dict(bytes=sink.size, sha256=sink.digest.hexdigest(), files=len(out.members),
                operandBytes=plan['end'] - plan['start'])


if __name__ == '__main__':
    with os.fdopen(3, 'rb', buffering=0) as image, os.fdopen(4, 'wb') as dest:
        print(json.dumps(emit(json.load(sys.stdin), Path(sys.argv[1]), image, dest)))

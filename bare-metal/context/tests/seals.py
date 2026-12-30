"""Prove the projection lifetime with real seals and an independently writable source."""
import errno
import hashlib
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'system'))
from immutable import check, identity, projections


def rejected(call, error):
    try:
        call()
    except OSError as exc:
        assert exc.errno == error, exc
    else:
        raise AssertionError('mutation succeeded')


page = os.sysconf('SC_PAGE_SIZE')
pages = [bytes([n])*page for n in range(6)]
runs = [[0,2], [4,6]]
root = 'fixture'
with tempfile.TemporaryFile() as source:
    source.write(b''.join(pages))
    source.flush()
    info = dict(root=root, page=page, leaves=0)
    image = SimpleNamespace(info=info, base=0, size=len(pages)*page,
                            fd=source.fileno(),
                            elf=b''.join(hashlib.sha256(p).digest() for p in pages))
    with projections(image, runs) as (fd, size, key, count):
        assert key == identity(root, page, runs).hex()
        assert key != identity(root, page, [[0,2],[3,5]]).hex()
        assert key != identity('another root', page, runs).hex()
        assert count == 4
        expected = b''.join(pages[:2]+pages[4:])
        check(fd,size)
        rejected(lambda: os.pwrite(fd,b'x',page), errno.EPERM)
        rejected(lambda: os.ftruncate(fd,size+1), errno.EPERM)
        rejected(lambda: os.ftruncate(fd,size-1), errno.EPERM)
        os.pwrite(source.fileno(),b'x',4*page)
        assert os.pread(fd, len(expected),page) == expected
        for changed, reason in [(runs,'invalid coefficient page 4'),
                                ([[1,3],[2,5]],'noncanonical projection coverage'),
                                ([[0,7]],'noncanonical projection coverage')]:
            try:
                with projections(image, changed):
                    raise AssertionError('invalid projection accepted')
            except ValueError as failure:
                assert str(failure)==reason, failure
    rejected(lambda: os.fstat(fd), errno.EBADF)
print('Seals rejected write, shrink and growth. Snapshot survived source mutation. New admission rejected it.')

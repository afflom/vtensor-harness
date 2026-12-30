"""A launcher-owned immutable projection image, independent of any guest."""
import contextlib
import fcntl
import hashlib
import mmap
import os
import struct

from media import TAG, elf_size

SEALS = fcntl.F_SEAL_WRITE | fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SEAL


def identity(root, page, runs):
    digest = hashlib.sha256(root.encode('ascii'))
    digest.update(struct.pack('<Q', page))
    for begin, end in runs:
        digest.update(struct.pack('<QQ', begin, end))
    return digest.digest()


def directory(prefix):
    # Caller has authenticated the firmware prefix against its package.
    import json
    offset = elf_size(prefix)
    _, size = TAG.unpack_from(prefix, offset)
    start = offset + TAG.size
    return json.loads(prefix[start:start + size])['shared']


def check(fd, size):
    if fcntl.fcntl(fd, fcntl.F_GET_SEALS) & SEALS != SEALS or os.fstat(fd).st_size != size:
        raise ValueError('projection image is not sealed at the admitted length')


@contextlib.contextmanager
def projections(image, runs):
    page = image.info['page']
    key = identity(image.info['root'], page, runs)
    limit = (image.size - image.base) // page
    previous = -1
    pages = 0
    for begin, end in runs:
        if not previous < begin < end <= limit:
            raise ValueError('noncanonical projection coverage')
        previous = end
        pages += end - begin
    size = (1 + pages) * page
    fd = os.memfd_create('prism-' + key.hex(), os.MFD_CLOEXEC | os.MFD_ALLOW_SEALING)
    try:
        if os.write(fd, key) != len(key):
            raise OSError('short projection identity')
        os.ftruncate(fd, size)
        os.lseek(fd, page, os.SEEK_SET)
        for begin, end in runs:
            pos = image.base + begin * page
            stop = image.base + end * page
            while pos < stop:
                copied = os.sendfile(fd, image.fd, pos, stop - pos)
                if not copied:
                    raise OSError('short projection input')
                pos += copied
        if os.lseek(fd, 0, os.SEEK_CUR) != size:
            raise ValueError('incomplete projection image')
        # Check the sealed destination, never a mutable precursor.
        fcntl.fcntl(fd, fcntl.F_ADD_SEALS, SEALS)
        check(fd, size)
        leaves = image.info['leaves']
        width = hashlib.sha256().digest_size
        with mmap.mmap(fd, size, access=mmap.ACCESS_READ) as sealed, memoryview(sealed) as data:
            if data[:len(key)] != key:
                raise ValueError('projection identity changed')
            at = page
            for begin, end in runs:
                for index in range(begin, end):
                    start = leaves + index * width
                    if hashlib.sha256(data[at:at+page]).digest() != image.elf[start:start+width]:
                        raise ValueError(f'invalid coefficient page {index}')
                    at += page
        yield fd, size, key.hex(), pages
    finally:
        os.close(fd)

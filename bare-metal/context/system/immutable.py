"""A launcher-owned immutable projection image, independent of any guest."""
import contextlib
import fcntl
import logging
import hashlib
import mmap
import os
import struct
import json
from pathlib import Path
from time import monotonic_ns
import zipimport
from cover import lower, observe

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
    offset = elf_size(prefix)
    _, size = TAG.unpack_from(prefix, offset)
    start = offset + TAG.size
    return json.loads(prefix[start:start + size])['shared']


def check(fd, size):
    if fcntl.fcntl(fd, fcntl.F_GET_SEALS) & SEALS != SEALS or os.fstat(fd).st_size != size:
        raise ValueError('projection image is not sealed at the admitted length')


def acquisition():
    from board import resources
    record = (__loader__.get_data('decoder.json') if isinstance(__loader__,zipimport.zipimporter)
              else Path(__file__).with_name('decoder.json').read_bytes())
    pins = json.loads(resources()[1])
    admission = json.loads(record)['admission']
    model = admission['prismModel']
    if (hashlib.sha256(record).hexdigest()!=pins['decoderRecord'] or
            admission['modelKappa']!=pins['decoder'] or model['modelKappa']!=pins['decoder']
            or not admission['complete'] or not admission['semanticValid']):
        raise ValueError('unbound projection authority')
    return lower(model['facets']['desiredState']['acquisition'])


@contextlib.contextmanager
def projections(image, runs):
    start = monotonic_ns()
    program = acquisition()
    page = image.info['page']
    runs = tuple(tuple(pair) for pair in runs)
    limit = (image.size - image.base) // page
    cover = program.plan(runs,limit,len(os.sched_getaffinity(0)))
    pages = cover.cardinality
    key = identity(image.info['root'], page, runs)
    ready = monotonic_ns()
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
        frozen = monotonic_ns()
        leaves = image.info['leaves']
        end = leaves + limit*program.digest().digest_size
        if leaves<0 or end>len(image.elf):
            raise ValueError('unbound leaf directory')
        with mmap.mmap(fd,size,access=mmap.ACCESS_READ) as sealed, memoryview(sealed) as data:
            if data[:len(key)] != key:
                raise ValueError('projection identity changed')
            with data[page:] as payload, memoryview(image.elf)[leaves:end] as evidence:
                elapsed,cpu = observe(program,cover,payload,evidence,page)
        logging.getLogger('prism.projections').info(
            'ACQUISITION %s capacity %d participants %d pages %d peak %d spans %d '
            'plan_ns %d stage_ns %d join_ns %d cpu_ns %d',
            program.identity,cover.capacity,cover.participants,pages,cover.peak,len(cover.intervals),
            ready-start,frozen-ready,elapsed,cpu)
        yield fd, size, key.hex(), pages
    finally:
        os.close(fd)

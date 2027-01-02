"""Observe page presence on the caller's immutable local model. No payload reads."""
import ctypes
import mmap
import os
import sys

lib = ctypes.CDLL(None, use_errno=True)
page = mmap.PAGESIZE
with open(sys.argv[1], 'rb') as f:
    stat = os.fstat(f.fileno())
    # Linux may withhold actual page information for non-owned mappings.
    if stat.st_uid != os.geteuid() or stat.st_size != int(sys.argv[2]):
        raise ValueError('Need the original owned volume')
    count = (stat.st_size + page - 1) // page
    flags = (ctypes.c_ubyte * count)()
    with mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_COPY) as view:
        base = ctypes.addressof(ctypes.c_byte.from_buffer(view))
        if lib.mincore(ctypes.c_void_p(base), ctypes.c_size_t(len(view)), flags):
            raise OSError(ctypes.get_errno(), 'mincore')
    with open(sys.argv[3], 'xb') as out:
        out.write(bytes(flags).translate(bytes(i & 1 for i in range(256))))
    print(page)

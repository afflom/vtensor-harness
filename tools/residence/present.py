"""Count fully occupied input pages with mincore. Never read their contents."""
import ctypes
import json
import mmap
import os
import sys

# Query the exact union. Never turn this observation into a lease.
plan = json.load(sys.stdin)
page = mmap.PAGESIZE
lib = ctypes.CDLL(None, use_errno=True)
total = live = 0
for file, part in zip(sys.argv[1:], plan, strict=True):
    if not part["ranges"]:
        continue
    with open(file, "rb") as fd:
        if os.fstat(fd.fileno()).st_size != part["bytes"]:
            raise ValueError("changed extent")
        with mmap.mmap(fd.fileno(), 0, access=mmap.ACCESS_COPY) as view:
            base = ctypes.addressof(ctypes.c_byte.from_buffer(view))
            for start, end in part["ranges"]:
                first = (start + page - 1) // page
                count = end // page - first
                if count <= 0:
                    continue
                flags = (ctypes.c_ubyte * count)()
                if lib.mincore(ctypes.c_void_p(base + first * page),
                               ctypes.c_size_t(count * page), flags):
                    raise OSError(ctypes.get_errno(), "mincore")
                total += count * page
                live += sum(x & 1 for x in flags) * page
print(json.dumps(dict(fullPagesBytes=total, presentBytes=live, pageBytes=page)))

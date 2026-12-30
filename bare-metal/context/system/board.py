"""Read the same board contract in the source checkout and the zip application."""
import hashlib
import struct
import json
from pathlib import Path
import zipimport

def resources():
    if isinstance(__loader__, zipimport.zipimporter):
        return (__loader__.get_data('board.json'), __loader__.get_data('provider.json'))
    here = Path(__file__).resolve().parent
    return (here.joinpath('board.json').read_bytes(),
            here.parent.joinpath('checks/provider.json').read_bytes())

def profile():
    raw, pins = resources()
    pins = json.loads(pins)
    admission = json.loads(raw)['admission']
    if (hashlib.sha256(raw).hexdigest() != pins['platformRecord']
            or admission['modelKappa'] != pins['platform']
            or not admission['complete'] or not admission['semanticValid']):
        raise ValueError('unbound board contract')
    return admission['prismModel']['facets']['desiredState']['execution']

PROFILE = profile()
RAM = PROFILE['memory']['ram']
ALIGNMENT = PROFILE['memory']['alignment']


def placement(code):
    """Resolve the bank from loaded memory, including zero-fill and the primary stack."""
    if (len(code) < 64 or code[:6] != b'\x7fELF\x02\x01'
            or struct.unpack_from('<HH', code, 16) != (2, 183)):
        raise ValueError('expected AArch64 executable')
    entry, offset, sections = struct.unpack_from('<QQQ', code, 24)
    size, count, stride, length, names = struct.unpack_from('<5H', code, 54)
    if (offset != 64 or size != 56 or stride != 64 or names >= length or offset + count*size > len(code)
            or sections + length*stride > len(code)):
        raise ValueError('invalid ELF directory')
    origin = RAM + PROFILE['memory']['firmwarePrefix']
    limit = origin
    metadata = set()
    executable = False
    for i in range(count):
        kind, flags, pos, vma, addr, used, extent, _ = struct.unpack_from('<II6Q', code, offset+i*size)
        if kind != 1:
            # GNU_STACK and GNU_RELRO carry metadata, with no additional load.
            if kind not in (0x6474e551, 0x6474e552) or kind in metadata:
                raise ValueError('unsupported or duplicate program header')
            metadata.add(kind)
            continue
        if (not extent or vma != addr or addr < limit or used > extent or pos+used > len(code)
                or addr+extent >= 1 << 64 or (limit == origin and addr != origin)):
            raise ValueError('invalid load extent')
        executable |= bool(flags & 1 and addr <= entry < addr+used)
        limit = addr+extent
        last = (flags, addr, used)
    entries = list(struct.iter_unpack('<IIQQQQIIQQ', code[sections:sections+length*stride]))
    pos, size = entries[names][4:6]
    if pos+size > len(code):
        raise ValueError('invalid string table')
    table = code[pos:pos+size]
    stack, = [(addr, length) for name, kind, flags, addr, _, length, *_ in entries
              if table.startswith(b'.prism.stack\0', name) and kind == 8 and flags & 3 == 3]
    start, span = stack
    if not executable:
        raise ValueError("missing executable entry")
    flags, addr, used = last
    if (not span or start+span != limit or start % ALIGNMENT or limit % ALIGNMENT
            or flags & 3 != 2 or addr > start or addr+used > start):
        raise ValueError('invalid stack placement')
    return limit, span

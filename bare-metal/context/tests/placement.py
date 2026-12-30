"""Check guest ownership independently of the launcher and linker generator."""
from pathlib import Path
import json
import re
import struct
import subprocess
import sys


def symbol(image):
    table = subprocess.check_output(['nm', '-n', image], text=True)
    stack, = re.findall(r'^([0-9a-f]+) . __stack_top$', table, re.M)
    lines = subprocess.check_output(['readelf', '-lW', image], text=True).splitlines()
    segments = [row.split() for row in lines if row.strip().startswith('LOAD ')]
    limit = max(int(row[3], 16)+int(row[5], 16) for row in segments)
    if int(stack, 16) != limit:
        raise ValueError('bank is not at linked high water')
    detail = subprocess.check_output(['readelf', '-SW', image], text=True)
    base, size = re.findall(r'\.prism.stack\s+NOBITS\s+(\w+)\s+\w+\s+(\w+)', detail)[0]
    if int(base, 16)+int(size, 16) != limit:
        raise ValueError('invalid linked stack extent')
    return limit, int(size, 16)


def check(trace, expected=None):
    def fields(pattern):
        values, = re.findall('^'+pattern+'$', trace, re.M)
        return tuple(map(int, values))
    bank, end, secondary, heap, limit = fields(r'BOOT bank (\d+) input_end (\d+) secondary (\d+) heap (\d+) limit (\d+)')
    width, stride = fields(r'TEAM cpus (\d+) stack_bytes (\d+)')
    if (not width or not stride or stride % 16 or bank % 16 or not bank < end
            or secondary != ((end+15) & ~15) or heap != secondary+(width-1)*stride or heap >= limit):
        raise ValueError('overlap or non-minimal placement')
    if expected and (bank, stride) != expected:
        raise ValueError('guest disagrees with linked image')
    return bank, stride


def exercise(image, tmp, topology, end):
    from board import placement
    from topology import write_image
    code = image.read_bytes()
    expected = symbol(image)
    if placement(code) != expected:
        raise ValueError('mismatched linker and launcher')
    bank, span = expected
    payload = b'odd alignment'
    header = struct.pack('<Q', end)+topology+struct.pack('<Q', len(payload))+payload
    files = [tmp/'first.elf', tmp/'second.elf']
    for dest in files:
        write_image(dest, code, end, b'', topology, payload)
    data = files[0].read_bytes()
    if data != files[1].read_bytes():
        raise ValueError('non-reproducible placement')
    rows = subprocess.check_output(['readelf','-lW',files[0]], text=True).splitlines()
    last = [row.split() for row in rows if row.strip().startswith('LOAD ')][-1]
    offset, vma, pma, size, mem = [int(x,16) for x in last[1:6]]
    if ((vma,pma,size,mem,last[6]) != (bank,bank,len(header),len(header),'R')
            or data[offset:] != header):
        raise ValueError('mismatched boot segment')
    # The compiler must refuse a grant whose last physical byte is used
    # by the final stack. There is then no storage for the heap.
    width, = struct.unpack_from('<Q',topology)
    floor = ((bank+len(header)+15) & ~15)+(width-1)*span
    try:
        write_image(tmp/'invalid', code, floor, b'', topology, payload)
    except ValueError as e:
        if 'insufficient RAM' not in str(e):
            raise
    else:
        raise ValueError('accepted insufficient memory')
    for pos in (0, 18, 32, 54, 56, 58):
        bad = bytearray(code)
        bad[pos] ^= 128
        try:
            placement(bad)
        except ValueError:
            continue
        raise ValueError(('accepted damaged executable',pos))


def ownership(events, *, active):
    """Check mutable ownership storage independently of guest pointer math."""
    event, = (line for line in events if line.startswith('OWNERSHIP lines '))
    lines, ports, used = map(int, re.fullmatch(
        r'OWNERSHIP lines (\d+) ports (\d+) bitmap (\d+)', event).groups())
    # AArch64 ABI. Count distinct occupied words by walking the ordinals.
    word = struct.calcsize('<Q')
    if not (0 < lines <= 1020 and 0 <= ports <= lines - 32 and (ports or not active)):
        raise ValueError('impossible shared port count')
    expected = {i // (8 * word) for i in range(ports)} if active else set()
    if used != word * len(expected) or events.index(event) >= events.index('READY Ready'):
        raise ValueError('wrong ownership reservation or publication boundary')
    return lines, ports, used


if __name__ == '__main__':
    root = Path(sys.argv[1])
    expected = symbol('image/kernel.elf') if '--linked' in sys.argv else None
    platform = json.loads(Path('system/board.json').read_bytes())['admission']
    memory = platform['prismModel']['facets']['desiredState']['execution']['memory']
    standalone = json.loads((root/'diskless.json').read_bytes())
    events = standalone['events']
    if ('PLATFORM '+platform['modelKappa'] not in events or events[-1] != 'DONE requests 1 state Cold'
            or not any(event.startswith('VALUES ') for event in events)):
        raise ValueError('standalone execution evidence mismatch')
    check('\n'.join(events))
    ownership(events, active=False)
    from models import sample
    _, expected_value = sample([3,-2,0,7], [2,1])
    if [e for e in events if e.startswith('VALUES ')] != [expected_value]:
        raise ValueError('incorrect observation')
    cmd = standalone['launch']
    if any(x in cmd for x in ('-drive', '-device', '-object', '-initrd')):
        raise ValueError('additional boot dependency')
    ram = int(cmd[cmd.index('-m')+1].removesuffix('M')) << 20
    if not events[0].endswith(' limit '+str(memory['ram']+ram)):
        raise ValueError('wrong diskless memory extent')
    heap, = re.findall(r' heap (\d+) limit ', events[0])
    if int(heap)-memory['ram'] < ram-(1<<20):
        raise ValueError('avoidable whole MiB in test grant')
    footprint = json.loads((root/'footprint.json').read_bytes())
    result = json.loads((root/'result.json').read_bytes())
    if footprint['decoder'] != result['decoder'] or footprint['firmware'] != result['candidate']['firmware']:
        raise ValueError('wrong footprint identity')
    published = (memory['ram']+footprint['linkedEndOffset'], footprint['primaryStackBytes'])
    if expected and expected != published:
        raise ValueError('changed linked footprint')
    expected = published
    for tag in ['board','pressure','save','resume','corrupt','candidate',
                'reverse/candidate','stream/candidate','deferred']:
        trace = (root/(tag+'.log')).read_text()
        expected = check(trace, expected)
        if tag == 'corrupt':
            if 'OWNERSHIP lines ' in trace:
                raise ValueError('failed binding published ownership')
        else:
            ownership(trace.splitlines(), active=True)
        private, = re.findall(r'^PHYSICAL ram_bytes (\d+) ',trace,re.M)
        limit, = re.findall(r'^BOOT .* limit (\d+)$',trace,re.M)
        if int(limit) != memory['ram']+int(private):
            raise ValueError('private RAM exceeded')
    print('Verified bank and stack stride across all candidate boots', *expected)

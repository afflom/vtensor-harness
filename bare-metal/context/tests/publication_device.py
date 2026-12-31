#!/usr/bin/env python3
"""Compare an independent directory walk, guest submissions and block backend.

Only a test child injects interruption. No change to the packaged firmware,
launcher or kernel. Neither host pointers nor checkpoint contents are exported.
"""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

EMULATOR = 'qemu-system-aarch64'


def emulator():
    command = [os.environ['PRISM_QEMU'], *sys.argv[1:]]
    if '-kernel' not in command:
        os.execv(command[0], command)
    if os.environ.get('INTERRUPT_SAVE') == 'root':
        # Let the entire transaction reach the launcher. Cut the serial
        # stream between the advertised root and the settlement event.
        with subprocess.Popen(command, close_fds=False, stdout=subprocess.PIPE) as vm:
            for line in vm.stdout:
                sys.stdout.buffer.write(line)
                sys.stdout.buffer.flush()
                if line.startswith(b'CHECKPOINT '):
                    vm.kill()
                    print('TEST interrupted at root', file=sys.stderr, flush=True)
                    break
        sys.exit(vm.returncode != 0)
    command += ['-trace', 'enable=virtio_blk_handle_write', '-trace', 'enable=blk_co_pwritev']
    if 'INTERRUPT_SAVE' not in os.environ:
        os.execv(command[0], command)
    # Terminate only this child, on the first observed backend write.
    # The launcher must see EOF without a guest commit.
    with subprocess.Popen(command, close_fds=False, stderr=subprocess.PIPE) as vm:
        for line in vm.stderr:
            if line.startswith(b'blk_co_pwritev '):
                vm.kill()
                print('TEST interrupted at backend', file=sys.stderr, flush=True)
                break
            sys.stderr.buffer.write(line)
    sys.exit(vm.returncode != 0)


if Path(sys.argv[0]).name == EMULATOR:
    emulator()


def require(condition, cause):
    if not condition:
        raise ValueError(cause)


def only(text, pattern):
    (hit,) = re.findall('^'+pattern+'$', text, re.M)
    return hit


def device(trace, sector):
    stream = []
    current = None
    owners = set()
    backends = set()
    for line in trace.splitlines():
        if line.startswith('virtio_blk_handle_write '):
            _, dev, _, req, _, origin, _, count = line.split()[1:]
            owners.add(dev)
            require(current is None, 'write issued outside exclusive lease')
            current = int(origin)*sector, int(count)*sector
        if line.startswith('blk_co_pwritev '):
            _, blk, _, bs, _, origin, _, length, _, flags = line.split()[1:]
            backends.add((blk,bs))
            require(current == (int(origin),int(length)), 'unmatched backend write')
            stream.append(current)
            current = None
    require(current is None and len(owners) == len(backends) == 1, 'ambiguous transport')
    return stream


def verify(result, reference):
    fields = 'firmware volume sector extents requests interruption recovery'.split()
    require(set(result) == set(fields), 'unknown evidence fields')
    require(result['firmware'] == only(reference, r'firmware (\w+)'), 'different firmware')
    require(result['interruption'] == dict.fromkeys(('backend','root'), result['volume'])
            and result['recovery'] == result['volume'] and
            re.fullmatch('[0-9a-f]{64}',result['volume']), 'lost state')
    size, total, limit, addresses = map(int, only(reference,
        r'PUBLICATION root (\d+) padded (\d+) transfer (\d+) descriptors \d+ resolved (\d+)'))
    off, length = map(int,only(reference,r'CHECKPOINT (\d+) (\d+) \w+'))
    count = int(only(reference,r'HISTORY reads 0 writes (\d+) received 0 sent \d+ end \d+'))
    sector = result['sector']
    require(isinstance(sector,int) and sector > 0 and limit > 0 and limit%sector == 0, 'transfer geometry')
    require(size == length and result['extents'][-1] == [off,length], 'root must be last')
    require(len(result['extents']) == count > addresses, 'lost directory member')
    cursor = 0
    requests = []
    for offset, logical in result['extents']:
        require(cursor == offset and logical > 0, 'unclaimed storage or alias')
        end = cursor + (logical+sector-1)//sector*sector
        while cursor < end:
            width = min(end-cursor,limit)
            requests.append([cursor,width])
            cursor += width
    require(cursor == total and requests == result['requests'], 'unjustified transfer or order')
    return len(requests)


def capture(folder, launcher, tmp):
    from checkpoint import check
    from volume import SECTOR
    (tmp/EMULATOR).symlink_to(Path(__file__).resolve())
    env = dict(os.environ, PATH=str(tmp)+os.pathsep+os.environ['PATH'],
               PRISM_QEMU=shutil.which(EMULATOR))
    session = tmp/'private.ctx'
    reference = (folder/'save.log').read_text()
    ram = int(only(reference,r'PHYSICAL ram_bytes (\d+) rom_bytes \d+ rom_base \d+')) >> 20
    firmware = only(reference,r'firmware (\w+)')

    def run(*request, interrupt=None):
        options = dict(env, INTERRUPT_SAVE=interrupt) if interrupt else env
        result = subprocess.run([sys.executable,launcher,'--trace','--ram',str(ram),
                                 '--session',session,*request,'/quit'],env=options,capture_output=True)
        trace = result.stderr.decode()
        require(not result.stdout and only(trace,r'firmware (\w+)') == firmware,'wrong run')
        if interrupt:
            require(result.returncode != 0 and 'TEST interrupted at '+interrupt in trace and
                    'guest did not settle' in trace and 'DONE requests' not in trace,
                    'interrupted publication settled')
            if interrupt == 'root':
                require(only(trace,r'CHECKPOINT (.+)') == only(reference,r'CHECKPOINT (.+)'),
                        'interruption did not reach the complete root')
            else:
                require('CHECKPOINT ' not in trace, 'interruption missed first write')
        else:
            result.check_returncode()
        return trace

    def digest():
        with session.open('rb') as data:
            from hashlib import file_digest
            return file_digest(data,'sha256').hexdigest()

    issued = run('/new')
    require(only(issued,r'CHECKPOINT (.+)') == only(reference,r'CHECKPOINT (.+)'), 'changed root')
    extents = []
    check(session,extents=extents)
    original = digest()
    interrupted = {}
    for boundary in ('backend','root'):
        run('/new',interrupt=boundary)
        interrupted[boundary] = digest()
        require(interrupted[boundary] == original, 'prior root changed at '+boundary)
    recovery = run()
    require(only(recovery,r'RESUMED (\d+) positions') == only(reference,r'PREFIX (\d+) positions')
            and 'CHECKPOINT ' not in recovery and 'blk_co_pwritev ' not in recovery and
            'DONE requests 0 state Cold' in recovery, 'recovery changed continuation')
    return json.loads(json.dumps(dict(firmware=firmware,sector=SECTOR,volume=original,
                interruption=interrupted,recovery=digest(),extents=extents,requests=device(issued,SECTOR))))


if __name__ == '__main__':
    directory = Path(sys.argv[1])
    destination = directory/'device.json'
    if len(sys.argv) == 3:
        with TemporaryDirectory() as work:
            report = capture(directory,Path(sys.argv[2]).resolve(),Path(work))
        verify(report,(directory/'save.log').read_text())
        with destination.open('x') as out:
            json.dump(report,out,separators=(',',':'))
            out.write('\n')
    print('Matched block transfers',verify(json.loads(destination.read_bytes()),(directory/'save.log').read_text()))

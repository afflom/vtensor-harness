"""Build a standalone matrix ELF and boot from a directory containing only that file."""
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import os
import struct
import subprocess
import sys

from models import base, model, machine, RAM, sample
from placement import symbol, check
from topology import physical_cores, write_image


def trial(export):
    with TemporaryDirectory() as build, TemporaryDirectory() as boot:
        root = Path(boot)
        elf = root/'prism-linear.elf'
        binary = Path(build)/'matrix'
        receipt = (base/'examples/linear.json', (base/'examples/linear.kappa').read_text().strip())
        model.build(binary, observation=('linear','matrix','output'), model=receipt)
        # Begin with the necessary per-CPU stack and linked address span.
        # Account for the discovered topology before launching any guest.
        # This is a lower-bound experiment, with no memory retry on failure.
        expected = symbol(binary)
        bank, stride = expected
        workers = physical_cores()-1
        ram = ((bank-RAM+workers*stride) >> 20)+1
        while True:
            cmd, topology = machine(['qemu-system-aarch64'], os.environ.copy(), build, ram)
            end = bank + struct.calcsize('<QQ') + len(topology)
            heap = ((end+15) & ~15) + workers*stride
            grant = ((heap-RAM) >> 20)+1
            if grant == ram:
                break
            if grant < ram:
                raise ValueError('non-monotonic platform geometry')
            ram = grant
        write_image(elf, binary.read_bytes(), RAM+(ram<<20), b'', topology, b'')
        from processor import frame
        payload = elf.read_bytes()
        frame(payload, expected)
        digest = sha256(payload).hexdigest()
        cmd += ['-chardev','stdio,id=board,signal=off','-serial','chardev:board','-kernel',elf.name]
        if list(root.iterdir()) != [elf] or any(x in cmd for x in ('-drive','-device','-object','-initrd')):
            raise ValueError('external boot input')
        (tag, data), result = sample([3,-2,0,7], [2,1])
        trace = []
        with subprocess.Popen(cmd, cwd=root, stdin=subprocess.PIPE, stdout=subprocess.PIPE) as guest:
            try:
                frames = iter([(tag, data), (0, b'')])
                for line in guest.stdout:
                    event = line.decode().rstrip()
                    trace.append(event)
                    if event.startswith('FAIL '):
                        raise ValueError(event)
                    if event == 'READY Ready':
                        field, body = next(frames)
                        guest.stdin.write(struct.pack('<QQ', len(body), field)+body)
                        guest.stdin.flush()
                    if event.startswith('DONE '):
                        break
            finally:
                guest.terminate()
        if trace[-1] != 'DONE requests 1 state Cold' or [x for x in trace if x.startswith('VALUES ')] != [result]:
            raise ValueError(trace)
        check('\n'.join(trace), expected)
        if f' heap {heap} limit {RAM+(ram<<20)}' not in trace[0]:
            raise ValueError('wrong guest address domain')
        if sha256(elf.read_bytes()).hexdigest() != digest or list(root.iterdir()) != [elf]:
            raise ValueError('persistent side effect')
        with export.open('xb') as dest:
            dest.write(elf.read_bytes())
        return dict(sha256=digest, bytes=elf.stat().st_size, launch=cmd, events=trace)


if __name__ == '__main__':
    print(json.dumps(trial(Path(sys.argv[1])), indent=2))

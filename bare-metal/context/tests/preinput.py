"""Boot the real Linux provider with only its unconditional value pages present."""
import json
import os
from pathlib import Path
import re
import resource
import subprocess
import sys

base = Path(__file__).resolve().parents[1]


def verify(image):
    sys.path.insert(0, str(base/'system'))
    from media import Image
    pages = json.loads(subprocess.check_output(
        ['node', 'tests/bindings.mjs', '--pages'], cwd=base))
    if not pages or pages != sorted(set(pages)):
        raise ValueError('invalid parameter coverage')

    def boot(fd):
        return subprocess.run([base/'target/release/prism-chat', '--image', f'/proc/self/fd/{fd}',
                               '--raw', '--trace', '--ram', '0'], pass_fds=[fd],
                              input='', text=True, capture_output=True,
                              preexec_fn=lambda: resource.setrlimit(resource.RLIMIT_CORE, (0, 0)))

    # A sparse anonymous volume has the original authenticated directory
    # and only the pages independently derived from the consumer graph.
    with Image(image) as volume, image.open('rb') as src, os.fdopen(
            os.memfd_create('prism-activation'), 'w+b', buffering=0) as tmp:
        page = volume.info['page']
        tmp.truncate(volume.size)
        tmp.write(volume.prefix)
        for i in pages:
            offset = volume.base + i*page
            src.seek(offset)
            tmp.seek(offset)
            tmp.write(src.read(page))
        ok = boot(tmp.fileno())
        ok.check_returncode()
        fills, = re.findall(r'^BINDINGS .* fills (\d+) ', ok.stderr, re.M)
        if (ok.stdout or int(fills) != len(pages) or '\nADMITTED ' not in ok.stderr
                or 'DONE requests 0 state Cold' not in ok.stderr or 'prediction ' in ok.stderr):
            raise ValueError('activation did not close with its exact dependency set')
        for i in sorted({pages[0],pages[-1]}):
            offset = volume.base + i*page
            tmp.seek(offset)
            original = tmp.read(1)
            tmp.seek(offset)
            tmp.write(bytes([original[0] ^ 1]))
            bad = boot(tmp.fileno())
            if (bad.returncode == 0 or bad.stdout or 'ADMITTED ' in bad.stderr
                    or 'BINDINGS ' in bad.stderr or f'invalid coefficient page {i}' not in bad.stderr):
                raise ValueError('invalid activation page accepted')
            tmp.seek(offset)
            tmp.write(original)
    print('Bound',len(pages),'authenticated pages without input. Refused first and last corruptions.')


if __name__ == '__main__':
    verify(Path(sys.argv[1]))

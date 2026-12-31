"""Build the resident firmware launcher against an existing read-only volume."""
from pathlib import Path
import sys, zipfile
from media import BASE, admitted, replacement

def bundle(volume,destination):
    prefix=(BASE/'image/kernel.elf').read_bytes()
    stamp=(BASE/'image/identity').read_text().strip()
    with admitted(volume) as current:
        replacement(current,prefix,stamp)
        with zipfile.ZipFile(destination,'x',zipfile.ZIP_DEFLATED,compresslevel=3) as z:
            for name in ('__main__.py','board.py','board.json','decoder.json','boot.py','immutable.py','cover.py','topology.py','media.py','volume.py'):
                z.write(BASE/'system'/name,name)
            z.write(BASE/'checks/provider.json','provider.json')
            z.write(BASE/'.local/prefix.bin','prefix')
            z.writestr('identity',current.stamp)
            z.writestr('firmware',prefix)
            z.writestr('firmware.sha256',stamp)
        print('volume',current.stamp,'firmware',stamp)

if __name__=='__main__':
    bundle(Path(sys.argv[1]),Path(sys.argv[2]))

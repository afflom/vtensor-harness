"""Counterfactual link from the actual compiler inputs, never executed.

A text symbol and a well-formed transfer pair cannot prove which instruction
was displaced. Require the original word at every recorded site when linking
the same objects without the fix. All artifacts live in the isolated rebuild.
"""
from pathlib import Path
import struct
import subprocess
import sys
import tarfile
from tempfile import TemporaryDirectory

from control import intervals, require
from processor import PROFILE, placement, symbols, verify


def recover(elf):
    checked = verify(elf, PROFILE, placement(elf))
    _, _, text, _ = symbols(elf)
    islands = []
    spans = intervals(elf, text, checked['functions'], checked['literalBytes'], islands)
    return text, spans, islands


def link(root, args, name):
    target = root / name
    sysroot = Path(subprocess.check_output(['rustc','--print','sysroot'],text=True).strip())
    host, = [s.split(': ')[1] for s in subprocess.check_output(
        ['rustc','-vV'],text=True).splitlines() if s.startswith('host: ')]
    executable = sysroot/'lib/rustlib'/host/'bin/rust-lld'
    response = root/(name+'.rsp')
    response.write_text('\n'.join(args)+'\n')
    subprocess.run([executable,'-flavor','gnu','@'+response.name,'-o',target.name],
                   cwd=root,check=True)
    return target.read_bytes()


def counterfactual(release, unpatched):
    _, spans, islands = recover(release)
    text, originals, other = recover(unpatched)
    require(not other, 'remaining erratum detour')
    sites = {entry for entry,_,_ in islands}
    require([s for s in spans if s[0] not in sites] == originals, 'different function layout')
    for _,site,displaced in islands:
        actual, = struct.unpack_from('<I',unpatched,text[4]+site-text[3])
        require(actual == displaced, 'different pre-link instruction')
    return len(islands)


def verify_link(archive):
    release = Path('target/aarch64-unknown-none/release/prism-image').read_bytes()
    with TemporaryDirectory() as temp:
        with tarfile.open(archive) as data:
            data.extractall(temp,filter='data')
        root = Path(temp)/archive.stem
        args = (root/'response.txt').read_text().splitlines()
        restored = link(root,args,'replay')
        require(restored == release,'could not reproduce link')
        if not recover(release)[2]:
            return 0
        option = '--fix-cortex-a53-843419'
        require(args.count(option) == 1,'ambiguous linker policy')
        args.remove(option)
        original = link(root,args,'comparison')
        count = counterfactual(release,original)
        section,_,islands = recover(release)
        for address,_,word in islands:
            changed = bytearray(release)
            offset = section[4]+address-section[3]
            # An altered immediate can still be a perfectly legal load.
            struct.pack_into('<I',changed,offset,word ^ (1 << 10))
            try:
                counterfactual(bytes(changed),original)
            except ValueError as error:
                if 'different pre-link instruction' not in str(error):
                    raise
            else:
                raise ValueError('different displacement accepted')
        return count


if __name__ == '__main__':
    print('Reproduced executable and verified',verify_link(Path(sys.argv[1])),'displaced instructions')

"""Challenge saved evidence against the independently rebuilt provider ELF."""
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from check_emitted import compare
from completion import load, require
from series import current
from transfer_law import Machine, location


def challenge(image, directory):
    owner='provider'
    program=load(directory/'completion.json')['programs'][owner]
    machine=Machine()
    processor=load(directory/'processor.json')
    with TemporaryDirectory() as tmp:
        path=Path(tmp)
        (path/(program['image']+'.elf')).symlink_to(image.resolve(strict=True))
        def reject(edit):
            leaf=deepcopy(program['finite'])
            edit(leaf)
            try:
                compare(path,owner,dict(program,finite=leaf),processor,machine)
            except ValueError as error:
                if str(error)!='emitted finite program differs from the verified realization':
                    raise
            else:
                raise ValueError('accepted substituted finite evidence')

        # An additional clobber need not affect *any* result. Its
        # rejection must follow from the actual calling convention.
        port=list(location(machine.decoder.registers['x19']))
        require(port not in program['finite']['abi']['writes'],'test requires a preserved register')
        reject(lambda f:f['abi']['writes'].append(port))
        reject(lambda f:f['abi']['inputs'].reverse())
        reject(lambda f:f['abi'].update(result=port))
        reject(lambda f:f.update(data=bytes(b^1 for b in bytes.fromhex(f['data'])).hex()))
        reject(lambda f:f.update(base=f['base']+1))
        reject(lambda f:f['rows'].reverse())
    print('Refused altered ABI, clobber, domain, placement and lifted effects against linked code')


if __name__=='__main__':
    challenge(Path('image/kernel.elf'),current())

"""Challenge saved evidence against the independently rebuilt provider ELF."""
from copy import deepcopy
import json
import subprocess
from math import prod
from pathlib import Path
from tempfile import TemporaryDirectory
from check_emitted import compare
from completion import load, require
from series import current
from transfer_law import Machine, location
from finite_machine import linked_function,validate,closed_effects,calling_convention


def independent():
    """Exercise the scalar lowering with no decoder, processor script or model data."""
    machine=Machine()
    rank=len(calling_convention(machine)['inputs'])
    cases=[([3],255),([1,2,1],256),([2,3,2],65537),([2]*rank,2**32+1)]
    with TemporaryDirectory() as tmp:
        path=Path(tmp)
        src=path/'laws.rs'
        obj=path/'laws.o'
        elf=path/'laws.elf'
        script="""
import {finiteFunction} from './system/protocol.mjs';
import {readFileSync} from 'node:fs';
console.log('#![no_std]');
for(const [i,[shape,extent,values]] of JSON.parse(readFileSync(0)).entries()){
  function table(axis){
    return axis===shape.length?values.shift():Array.from({length:shape[axis]},()=>table(axis+1));
  }
  console.log(finiteFunction('law'+i,shape,extent,table(0)));
}
"""
        demands=[(s,n,[-1 if i==0 else n-i for i in range(prod(s))]) for s,n in cases]
        src.write_bytes(subprocess.check_output(['node','--input-type=module','-e',script],
                                                 input=json.dumps(demands).encode()))
        root=Path(subprocess.check_output(['rustc','--print','sysroot'],text=True).strip())
        host=subprocess.check_output(['rustc','-vV'],text=True).split('host: ')[1].splitlines()[0]
        linker=root/'lib/rustlib'/host/'bin/rust-lld'
        sysroot=Path('../.local/sysroot')
        args=['--sysroot',sysroot] if sysroot.is_dir() else []
        subprocess.run(['rustc',*args,'--crate-type=lib','--target=aarch64-unknown-none',
                        '--emit=obj',src,'-o',obj],check=True)
        subprocess.run([linker,'-flavor','gnu','-e','law0',obj,'-o',elf],check=True)
        data=elf.read_bytes()
        for i,(shape,n,values) in enumerate(demands):
            record,_=linked_function(elf,data,machine,'law'+str(i))
            leaf=json.loads(json.dumps(record))
            validate(leaf,machine.profile,shape,n,values)
            closed_effects(leaf,shape,n)
            if n>255:
                try:
                    validate(dict(leaf,base=leaf['base']+1),machine.profile,shape,n,values)
                except ValueError as error:
                    require('misaligned' in str(error),'alignment proof not exercised')
                else:
                    raise ValueError('accepted an unaligned table')
    print('Validated',len(cases),'independently linked geometries across all word carriers')


def challenge(image, directory):
    owner='provider'
    program=load(directory/'completion.json')['programs'][owner]
    machine=Machine()
    processor=load(directory/'processor.json')
    from reply_flow import backing
    backing(image,program).settle()
    for altered in [dict(program,image=''),dict(program,mappings=program['mappings'][1:])]:
        try:
            backing(image,altered)
        except ValueError:
            continue
        raise ValueError('accepted foreign reply backing')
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
    independent()
    challenge(Path('image/kernel.elf'),current())

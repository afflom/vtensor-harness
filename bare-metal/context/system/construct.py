"""Realize the provider from its relocated operands before publishing a boot identity."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import sys

from assemble import lower
from completion import linked
from control import require
from import_sail import verify
from media import seal


def construct(archive,destination):
    verify()
    destination.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=destination) as stage:
        work=Path(stage)
        # The linker is the placement witness. Only the constructor's output
        # may be installed, and only after relifting every placed transfer.
        seal(work)
        candidate=work/'kernel.elf'
        with (work/'terms.ndjson').open('x+') as graph:
            program=linked(candidate,archive,effects=graph)
            graph.seek(0)
            lower(graph,work)
        name=program['image']
        executable=work/(name+'.elf')
        require(executable.read_bytes()==candidate.read_bytes(),'physical construction changed')
        frames=json.loads((work/(name+'.frames')).read_bytes())
        require(frames==[[r['continuity'],r['system'],r['retirements']] for r in program['regions']],
                'changed physical frame')
        (work/'layout.json').replace(destination/'layout.json')
        executable.replace(destination/'kernel.elf')
        (work/'identity').replace(destination/'identity')


if __name__=='__main__':
    construct(*map(Path,sys.argv[1:]))

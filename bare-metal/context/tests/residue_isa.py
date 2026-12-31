"""Check the widening instruction inventory of each linked residue worker."""
from collections import Counter
from hashlib import sha256
import json
import re
import sys
import tempfile
import zipfile
from pathlib import Path

from instructions import base, decode, workers


def accumulation(instructions, vectors, span):
    # Widening products and multiply-adds contribute identically at each
    # width. LLVM may fold a zero seed into the first widening multiply.
    products = Counter()
    for line in instructions:
        op = line.split()[0]
        if op.startswith(('sqd', 'sqadd', 'sqsub', 'uqadd', 'uqsub')):
            raise ValueError('saturating residue operation')
        if op in ('smull', 'smlal', 'smull2', 'smlal2'):
            form = re.match(r'\w+\s+v\d+\.(8h|4s),', line)
            if not form:
                raise ValueError('unknown widening shape')
            products[form[1]] += 1
    # One paired product and one entire wide gain update each use two
    # vector instructions. Distinct multipliers cannot share an update.
    terms, updates = products['8h'], products['4s']
    joins = (vectors + span - 1) // span
    if not terms or terms % 2 or updates % 2 or terms * joins != updates * vectors:
        raise ValueError(('unexpected gain incidence', terms, updates))
    return dict(byteProducts=terms, gainProducts=updates)


def audit(path, model, firmware):
    code = path.read_bytes()
    if firmware != sha256(code).hexdigest():
        raise ValueError('unbound firmware')
    execution = model['facets']['desiredState']['execution']
    equations = execution['contractions']['equations']
    specialized = 'residues' in execution and 'coordinates' in execution['residues']['realization']
    p = json.loads((base/'system/console.json').read_bytes())['admission']['prismModel']
    projection = p['facets']['desiredState']['execution']['projection']
    needed = {}
    for wire, name in projection['binding'].items():
        digest = projection['domain']['consumers'][name]['reduction']
        state = equations[digest]['state']
        if any(v['domain'] == 'residues' for v in state.values()):
            needed[str(projection['domain']['wire'][wire])] = digest
    from residues import derive
    records = model['facets']['desiredState']['execution']['representations']
    layouts = {**records['affine'], **records['vectors']}
    plans = {str(projection['domain']['wire'][w]): derive(layouts[name])
             for w, name in projection['binding'].items() if str(projection['domain']['wire'][w]) in needed}
    report = []
    with decode() as disassemble:
        for symbol, assembly in workers(path, code, disassemble):
            digest = 'blake3:' + re.search(r'::Fold_([0-9a-f]{64})', symbol)[1]
            if digest not in needed.values():
                continue
            wire = re.search(r'::Contraction<[^<]+<(\d+)[,>]',symbol)[1]
            if needed.get(wire) != digest:
                raise ValueError('wire and reduction disagree')
            v, s = plans[wire]['vectors'], plans[wire]['span']
            evidence = accumulation(assembly,v,s)
            shifts = [i for i, line in enumerate(assembly) if line.split()[0] in ('ushl','sshl')]
            if specialized and shifts:
                raise ValueError('variable vector shift in specialized coefficient worker')
            edges = []
            for i, line in enumerate(assembly):
                back = re.fullmatch(r'b\.\w+\s+#-(\d+)',line)
                if back:
                    distance, extra = divmod(int(back[1]), 4)
                    if not extra and any(i-distance <= pos < i for pos in shifts):
                        edges.append(distance + 1)
            report.append(dict(tag=int(wire), reduction=digest, instructions=len(assembly),
                               variableShifts=len(shifts), enclosingBranches=edges, **evidence))
            corrupt = list(assembly)
            corrupt.pop(next(i for i, line in enumerate(corrupt) if line.split()[0] in ('smull','smlal')))
            for changed in (corrupt, [*assembly, 'sqadd v0.8h, v1.8h, v2.8h']):
                try:
                    accumulation(changed,v,s)
                except ValueError:
                    continue
                raise ValueError('accepted altered widening program')
    if set(needed) != {str(w['tag']) for w in report}:
        raise ValueError('unobserved residue program')
    return dict(firmware=firmware, decoder=model['modelKappa'], workers=report)


if __name__ == '__main__':
    if len(sys.argv)==1:
        path = base/'image/kernel.elf'
        document = json.loads((base/'system/decoder.json').read_bytes())
        report = audit(path, document['admission']['prismModel'], (path.parent/'identity').read_text().strip())
    else:
        bundle, = sys.argv[1:]
        with tempfile.TemporaryDirectory() as work, zipfile.ZipFile(bundle) as z:
            path = Path(work)/'kernel.elf'
            path.write_bytes(z.read('firmware'))
            document = json.loads(z.read('decoder.json'))
            report = audit(path, document['admission']['prismModel'], z.read('firmware.sha256').decode().strip())
    print(json.dumps(report, indent=2))

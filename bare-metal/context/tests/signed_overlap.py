"""Measure exact IQ3 pair overlap in real operands for one common input.

Choose the endpoints of the first compatible routed family of each format.
The experiment is independent of the router, with no activation trace needed.
"""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

base = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(base / 'system'))
from media import Image


def sdk():
    program = """
    use prism_products::layout::*;
    use prism_products::{SUMS, LANES, Grid};
    use std::io::Write;
    fn main() {
        println!("{} {} {} {} {} {} {} {} {} {} {} {}", LANES,SUMS,VECTOR,GRID_CODES,
            GRID_MASKS,HALF_BYTES,SIGN_BITS,BANK,GRID_BYTES/VECTOR,Grid::Indexed.bytes(),
            Grid::Explicit.bytes(),NIB);
        let mut w=std::io::stdout().lock();
        for s in 0..(1<<SIGN_BITS){w.write_all(&[sign(s)]).unwrap();}
        for code in 0..GRID_BYTES/VECTOR{
            for mask in 0..1<<VECTOR{
                w.write_all(&signed(code,mask).map(|v|v as u8)).unwrap();
            }
        }
    }
    """
    deps = base / 'target/release/deps'
    lib, = deps.glob('libprism_products-*.rlib')
    with tempfile.TemporaryDirectory() as d:
        exe = Path(d) / 'sdk'
        subprocess.run(['rustc', '--edition=2021', '-Cpanic=abort', '-L', 'dependency='+str(deps),
                        '--extern', 'prism_products='+str(lib), '-', '-o', exe],
                       input=program.encode(), check=True)
        dims, tables = subprocess.check_output([exe]).split(b'\n', 1)
    return tuple(map(int, dims.split())), tables


def audit(image):
    (lanes, sums, vector, codes, masks, half, bits, bank, entries,
     indexed, explicit, nib), tables = sdk()
    parity, grid = tables[:1<<bits], tables[1<<bits:]
    assert len(grid) == entries * (1 << vector) * vector and nib == vector
    directory = base / '.local/system'
    graph = json.loads((directory / 'graph.json').read_text())['bindings']
    leaves = (directory / 'image.pages').read_bytes()

    def pairs(w, expert):
        offset, length, kind, width, rows, count, pitch = w
        unit = {18:indexed, 21:explicit}[kind]
        assert width % lanes == 0 and length == rows * count * (width // lanes) * unit
        offset += expert * pitch
        page = vol.info['page']
        start, delta = divmod(offset, page)
        length //= count
        n = (delta + length + page - 1) // page
        data = os.pread(vol.fd, n*page, vol.base + start*page)
        for j in range(n):
            h = hashlib.sha256(data[j*page:(j+1)*page]).digest()
            at = (start+j)*len(h)
            if h != leaves[at:at+len(h)]:
                raise ValueError('different coefficient page')
        for i in range(length // unit):
            first = i % (width // lanes) * lanes
            pos = delta + i * unit + half
            aux = pos + codes
            for g in range(sums):
                if kind == 18:
                    off = aux + g * vector
                    word = int.from_bytes(data[off:off+vector], 'little')
                for j in range(codes // sums):
                    k = g * (codes // sums) + j
                    c = data[pos+k]
                    if kind == 18:
                        signs = parity[(word >> (bits * (j//2))) & (len(parity)-1)]
                    else:
                        c += bank * (1 + ((data[aux+g] >> j) & 1))
                        signs = data[aux+sums+g*masks+j//2]
                    mask = (signs >> (nib * (j % 2))) & ((1 << nib) - 1)
                    address = ((c << vector) + mask) * vector
                    for t in range(0,vector,2):
                        # Equal coordinate proves the same activation pair
                        # for any common input, without relying on coincidences.
                        yield first+k*vector+t, grid[address+t:address+t+2]

    result = {}
    with Image(image,(base/'checks/volume.sha256').read_text().strip()) as vol:
        at = vol.info['leaves']
        assert vol.elf[at:at+len(leaves)] == leaves
        for name,w in graph.items():
            fmt = w[2]
            if fmt in result or fmt not in (18,21) or not name.endswith('ffn_gate_exps.weight'):
                continue
            up = graph[name.replace('gate_exps','up_exps')]
            if w[2:6] != up[2:6] or w[5] < 2:
                continue
            gate = set(pairs(w,0))
            measures = []
            for expert in (0,w[5]-1):
                hits = total = 0
                for pair in pairs(up, expert):
                    total += 1
                    hits += pair in gate
                assert 0 < hits <= total == up[3]*up[4]//2
                measures.append(dict(up_expert=expert,uses=total,previously_selected=hits))
            result[fmt]=dict(gate=name,gate_expert=0,distinct=len(gate),comparisons=measures)
    if set(result) != {18,21}:
        raise ValueError('missing routed family')
    return result


if __name__ == '__main__':
    print(json.dumps(audit(sys.argv[1]),indent=2))

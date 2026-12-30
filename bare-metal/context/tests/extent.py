"""Corrupt an interior page of the first grouped projection on a private sparse disk."""
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import zipfile

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'system'))
from media import Image
from boot import serve

dest = Path(sys.argv[1]).resolve()
checks = root / 'checks'
g = json.loads((root / '.local/system/graph.json').read_text())
first = json.loads((root / '.local/system/stages.json').read_text())[0]
case = json.loads((checks / 'hi.json').read_text())
page = g['page']
bindings = g['bindings']
if first['conditional']:
    raise ValueError('the control needs an unconditioned first layer')
prefix = f"blk.{first['layer']}.hc_attn_"
start, length, *_ = bindings[prefix + 'down_inject.weight']
norm = bindings[prefix + 'norm.weight'][0]
damaged = (start + length//2)//page
if not start//page < damaged < (start+length-1)//page:
    raise ValueError('control has no interior page')
with zipfile.ZipFile(dest / 'prism-board-chat.pyz') as bundle:
    stamp = bundle.read('identity').decode().strip()
    firmware = bundle.read('firmware'), bundle.read('firmware.sha256').decode().strip()
def reject(damaged, end):
    with tempfile.TemporaryDirectory() as tmp, Image(dest / 'prism.img', stamp) as src:
        probe = Path(tmp) / 'probe.img'
        with probe.open('xb') as f:
            f.write(src.prefix)
            f.truncate(src.size)
            def copy_extent(offset, size):
                first_page = offset//page
                end = (offset+size-1)//page + 1
                for i in range(first_page,end):
                    pos = src.base + i*page
                    data = bytearray(os.pread(src.fd,page,pos))
                    if len(data) != page:
                        raise ValueError('short image')
                    if i == damaged:
                        data[0] ^= 1
                    f.seek(pos)
                    f.write(data)
            base, n, _, _, rows, count, _ = bindings['token_embd.weight']
            stride = n//(count*rows)
            for token in case['input']:
                copy_extent(base + token*stride,stride)
            copy_extent(norm,end-norm)
        trace = io.StringIO()
        try:
            with contextlib.redirect_stderr(trace):
                serve(probe, stamp, int((checks/'ram.mib').read_text()),
                      [(case['prompt'].encode(),1)], firmware, b'', True, None, True)
        except ValueError as failure:
            if str(failure) != f'invalid coefficient page {damaged}' or 'ATTACH ' in trace.getvalue():
                raise
        else:
            raise AssertionError('corrupt transfer admitted')
        print('Rejected interior coefficient page',damaged,'before prediction')

print('firmware',firmware[1])
reject(damaged,start+length)
# Also damage a full page owned solely by the second operator. Every
# page of the joint transfer must pass before either operand may run.
if first['recurrent']:
    layer = f"blk.{first['layer']}."
    q, q_len, *_ = bindings[layer + 'attn_qkv_gate.weight']
    gate, gate_len, *_ = bindings[layer + 'ssm_beta_alpha.weight']
    inside = (gate + page - 1)//page
    if q+q_len == gate and (inside+1)*page <= gate+gate_len:
        reject(inside,gate+gate_len)

# Verify that a sealed shared disk does not confer trust on the raw disk.
# Give the VM the real immutable projections and a sparse raw volume
# missing the first selected embedding. It must fail before any prediction.
from immutable import directory, projections
from media import replacement
from boot import _run
with tempfile.TemporaryDirectory() as tmp, Image(dest / 'prism.img', stamp) as src:
    damaged_volume = Path(tmp) / 'selected.img'
    with damaged_volume.open('xb') as f:
        f.write(src.prefix)
        f.truncate(src.size)
    code = replacement(src, *firmware)
    offset, size, _, _, rows, count, _ = bindings['token_embd.weight']
    target = (offset + case['input'][0] * (size//(rows*count)))//page
    trace = io.StringIO()
    with projections(src, directory(firmware[0])) as lease, Image(damaged_volume, stamp) as sparse:
        try:
            _run(sparse, code, lease[0], int((checks/'ram.mib').read_text()),
                 [(case['prompt'].encode(),1)], b'', True, None, True,
                 lambda *args: print(*args, file=trace))
        except RuntimeError:
            if f'FAIL invalid coefficient page {target}\n' not in trace.getvalue() or 'prediction ' in trace.getvalue():
                raise RuntimeError(trace.getvalue())
        else:
            raise AssertionError('invalid selected page received shared authority')
        print('Guest refused damaged selected page', target, 'with sealed projections attached')

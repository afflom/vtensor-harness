"""Read the linked AArch64 row workers through the build toolchain's LLVM disassembler."""
from collections import Counter
from contextlib import contextmanager
import argparse
import os
import tempfile
import zipfile
import ctypes as c
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess

base = Path(__file__).resolve().parents[1]


def output(*args):
    return subprocess.check_output(args, text=True, env={**os.environ, 'LC_ALL':'C'})


@contextmanager
def decode():
    sysroot = Path(output('rustc','--print','sysroot').strip())
    library, = (sysroot/'lib').glob('libLLVM.so.*-rust-*')
    llvm = c.CDLL(str(library))
    for initialize in (llvm.LLVMInitializeAArch64TargetInfo, llvm.LLVMInitializeAArch64TargetMC,
                       llvm.LLVMInitializeAArch64Disassembler):
        initialize.restype = None
        initialize()
    create = llvm.LLVMCreateDisasmCPUFeatures
    ptr = c.c_void_p
    create.argtypes = [c.c_char_p,c.c_char_p,c.c_char_p,ptr,c.c_int,ptr,ptr]
    create.restype = ptr
    engine = create(b'aarch64-unknown-none',b'generic',b'+dotprod,+sha2',None,0,None,None)
    if not engine:
        raise ValueError('AArch64 disassembler unavailable')
    disasm = llvm.LLVMDisasmInstruction
    disasm.argtypes = [ptr,c.c_char_p,c.c_uint64,c.c_uint64,ptr,c.c_size_t]
    disasm.restype = c.c_size_t
    llvm.LLVMDisasmDispose.argtypes = [ptr]
    llvm.LLVMDisasmDispose.restype = None
    try:
        def instructions(code,address):
            pos = 0
            text = c.create_string_buffer(c.sizeof(c.c_uint32))
            while pos < len(code):
                # LLVM reports the decoded size in bytes. Decode a single
                # fixed-width A64 instruction and reject any unknown byte.
                raw = code[pos:pos+4]
                while True:
                    n = disasm(engine,raw,len(raw),address+pos,text,len(text))
                    if n != 4 or not text.value:
                        raise ValueError(('invalid A64 instruction',address+pos))
                    if len(text.value)+1 < len(text):
                        break
                    text = c.create_string_buffer(2*len(text))
                yield text.value.decode().strip()
                pos += n
        yield instructions
    finally:
        llvm.LLVMDisasmDispose(engine)


# Discover the actual numerical closures by their projection namespace
# and terminal callable shape. The adapter type and the nesting depth are
# independent of the reduction contract. check() still requires an exact
# per-equation multiset and rejects anonymous or foreign kernels.
def projection_symbols(path):
    for line in output('nm','-C','-S',path).splitlines():
        hit=re.fullmatch(r'(\w+) (\w+) [tT] (<prism_image::projection::.+::\{closure#\d+\})',line)
        if hit:
            yield int(hit[1],16),int(hit[2],16),hit[3]


def workers(path, code, instructions):
    sections = output('readelf','-SW',path)
    start, offset, size = (int(x,16) for x in re.search(
        r'\] \.text\s+PROGBITS\s+(\w+)\s+(\w+)\s+(\w+)',sections).groups())
    for addr,length,symbol in projection_symbols(path):
        if not (start <= addr < addr+length <= start+size):
            raise ValueError('worker outside executable section')
        origin = offset + addr-start
        assembly = list(instructions(code[origin:origin+length],addr))
        yield symbol,assembly


def dependencies(term):
    if isinstance(term,str):
        yield term
    else:
        for child in term[1:]:
            yield from dependencies(child)


def effects(start, assembly, symbols):
    # The inner recurrence has no authority to dispatch a computed
    # target, invoke a device or enter an exception deliberately. Keep
    # direct calls visible, including compiler-inserted refusal paths.
    calls=Counter()
    for index,line in enumerate(assembly):
        op,*args=line.split()
        if op in {'br','blr','brk','hlt','hvc','smc','svc','eret','wfi','wfe','sev','sevl'}:
            raise ValueError(('unadmitted worker transfer',line))
        if op=='bl':
            relative,=args
            if not relative.startswith('#'):
                raise ValueError(('unresolved worker target',line))
            address=start+4*index+int(relative[1:],0)
            if address not in symbols:
                raise ValueError(('unbound worker callee',address))
            calls[symbols[address]]+=1
    return dict(sorted(calls.items()))


def check(path, decoder_path):
    data = path.read_bytes()
    stamp = sha256(data).hexdigest()
    if stamp != (path.parent/'identity').read_text().strip():
        raise ValueError('firmware identity mismatch')
    decoder = json.loads(decoder_path.read_bytes())['admission']['prismModel']
    equations = decoder['facets']['desiredState']['execution']['contractions']['equations']
    symbols={int(match[1],16):match[2] for match in re.finditer(
        r'^(\w+) [tT] (.+)$',output('nm','-C',path),re.M)}
    entries={name:addr for addr,_,name in projection_symbols(path)}
    counts = Counter()
    report = []
    with decode() as instructions:
        for symbol, assembly in workers(path,data,instructions):
            fold, = re.findall('::Fold_([a-f0-9]{64})',symbol)
            address = 'blake3:'+fold
            state = equations[address]['state']
            ops = Counter(line.split()[0] for line in assembly)
            if any(op.startswith(('fmadd','fmsub','fnmadd','fnmsub','fmla','fmls')) for op in ops):
                raise ValueError(('fused floating-point update',symbol))
            if not ops['fmul'] or not ops['fadd']:
                raise ValueError(('missing ordered arithmetic',symbol))
            if any(s['precision']=='f64' for s in state.values()) and not ops['fcvt']:
                raise ValueError(('missing precision change',symbol))
            terms = equations[address]['transition']['state'].values()
            if any('integer' in dependencies(t) for t in terms) and not ops['sdot']:
                raise ValueError(('missing admitted signed dot',symbol))
            counts[address] += 1
            report.append(dict(reduction=address,instructions=len(assembly),
                               calls=effects(entries[symbol],assembly,symbols),
                               stackReferences=sum('[sp' in line for line in assembly),
                               byteLoads=ops['ldrb'],bitwiseMerges=ops['orr'],
                               signedDots=ops['sdot'],adds=ops['fadd'],products=ops['fmul'],
                               horizontalAdds=sum(line.split()[0]=='addv' and '.4s' in line for line in assembly),
                               vectorGainAdds=sum(line.split()[0]=='mla' and '.4s' in line for line in assembly)))
    projection = json.loads((base/'system/console.json').read_bytes())['admission']['prismModel']
    consumers = projection['facets']['desiredState']['execution']['projection']['domain']['consumers']
    expected = Counter()
    for law in consumers.values():
        key = law['reduction']
        expected[key] += 1
        # A second basis for the same minimum is reachable by substitution.
        terms = equations[key]['transition']['state'].values()
        if any('correction' in dependencies(term) for term in terms):
            expected[key] += 1
    if counts!=expected or set(counts)!=set(equations):
        raise ValueError('unobserved or extra worker')
    return dict(firmware=stamp,decoder=decoder['modelKappa'],workers=report)


def previous(bundle):
    # Read data members only. Require agreement with the archived decoder
    # and with every preexisting per-worker field before adding observations.
    with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(bundle) as source:
        root = Path(tmp)
        stamp = source.read('firmware.sha256').decode().strip()
        matches = []
        for path in (base/'checks').glob('*/instructions.json'):
            record = json.loads(path.read_bytes())
            if record['firmware'] == stamp:
                matches.append((path,record))
        (path,record), = matches
        decoder = path.parent/'decoder.json'
        if decoder.read_bytes() != source.read('decoder.json'):
            raise ValueError('different archive decoder')
        (root/'identity').write_text(stamp)
        (root/'kernel.elf').write_bytes(source.read('firmware'))
        report = check(root/'kernel.elf', decoder)
        if report['decoder'] != record['decoder']:
            raise ValueError('different model receipt')
        for old, updated in zip(record['workers'], report['workers'], strict=True):
            if any(updated[key] != value for key,value in old.items()):
                raise ValueError('different archived worker')
        return report


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--previous', type=Path)
    args = parser.parse_args()
    audit = previous(args.previous) if args.previous else check(base/'image/kernel.elf',base/'system/decoder.json')
    print(json.dumps(audit,indent=2))

"""Differential observation of the imported alphabet on the board's QEMU.

A TCG class is a lossy observation. It is never a substitution rule or a
witness of architectural ordering, exception safety or multi-core progress.
"""
from collections import Counter, defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import os
import re
import subprocess
import sys

from models import RAM, machine
from streaming import geometry
from control import WORD, DIRECT, require
from objects import reference_library
from processor import PROFILE
from retirement import WORDS
from import_sail import verify


def kernel(work,words):
    # A terminal branch to itself supplies a sentinel outside the alphabet.
    branch,=[encoding for _,encoding,_,_,op in DIRECT if op=='b']
    probe=work/'alphabet.bin'
    probe.write_bytes(b''.join(w.to_bytes(WORD,'little') for w in [*words,branch]))
    source=work/'alphabet.rs'
    source.write_text('''#![no_std]
#![no_main]
#[panic_handler] fn panic(_: &core::panic::PanicInfo)->! { loop {} }
core::arch::global_asm!(r#".text
.global _start
_start:
.incbin "alphabet.bin"
"#);
''')
    unit=PROFILE['frameUnit']
    elf=work/'alphabet.elf'
    subprocess.run(['rustc','--edition='+unit['dialect'],'--target='+unit['target'],
                    '--sysroot='+str(reference_library(PROFILE).parents[3]),
                    '-C','link-arg=-Ttext='+hex(RAM),'-C','panic=abort',
                    '-o',elf,source],cwd=work,check=True)
    return elf


def observe(cmd,words):
    mark=re.compile(r'^\s*---- ([\da-f]+)\b')
    chunks=[]
    origin=None
    with subprocess.Popen(cmd,stderr=subprocess.PIPE,text=True) as guest:
        try:
            for line in guest.stderr:
                m=mark.match(line)
                if m:
                    pc=int(m[1],16)
                    if origin is None:
                        require(pc in (0,RAM),'unknown TCG address convention')
                        origin=pc
                    require(pc==origin+len(chunks)*WORD,'translation order changed')
                    if len(chunks)==len(words):
                        return chunks
                    chunks.append([])
                elif line.startswith('Trace '):
                    # Unchained traces make an early loop observable.
                    require(bool(chunks and chunks[-1]) and not chunks[-1][-1].startswith('Trace '),
                            'no progress to terminal word')
                    chunks[-1].append(line.strip())
                elif chunks and line.strip():
                    chunks[-1].append(line.strip())
            raise ValueError('missing terminal PC')
        finally:
            guest.terminate()


def compare(words,chunks):
    grouped=defaultdict(set)
    kinds=Counter()
    for i,(word,ops) in enumerate(zip(words,chunks,strict=True)):
        event=WORDS[word]['event']
        if not event:
            require(not ops,str(ops))
        elif WORDS[word]['writes']:
            require(ops==['mov_i64 exclusive_addr,$0xffffffffffffffff'],str(ops))
        elif len(event)>1:
            mode={'MBReqTypes_Reads':'rr+rw','MBReqTypes_Writes':'ww','MBReqTypes_All':'all'}[event[-1]]
            require(ops==['mb seq:'+mode],str(ops))
            grouped[mode].add(tuple(event))
        else:
            require(event==['InstructionSynchronizationBarrier'],'unknown TCG action')
            require(ops[0]=='add_i64 pc,pc,$'+hex((i+1)*WORD),str(ops))
            require(ops[1].startswith('call lookup_tb_ptr,') and ops[2].startswith('goto_ptr '),str(ops))
        kinds[event[0] if event else 'silent']+=1
    print('Checked',len(words),'translations',dict(kinds))
    print('Distinct actions per access class',{k:len(v) for k,v in grouped.items()})


if __name__=='__main__':
    verify()
    ram,_=geometry(json.loads((Path(sys.argv[1])/'diskless.json').read_bytes()))
    words=list(WORDS)
    with TemporaryDirectory() as work:
        cmd,_=machine(['qemu-system-aarch64'],os.environ.copy(),work,ram>>20)
        elf=kernel(Path(work),words)
        print(subprocess.check_output([cmd[0],'--version'],text=True).splitlines()[0])
        compare(words,observe([*cmd,'-kernel',str(elf),'-d','op,exec,nochain'],words))

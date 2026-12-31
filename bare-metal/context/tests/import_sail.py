"""Reduce a pinned Sail decoder to ordinary-retirement effect relations.

Install and check the two authenticated upstream files on first use. Only
source rows that lead to a closed selector and a known leaf are exported.
No target word, encoding mask or operand enumeration is supplied by hand.
"""
from functools import cache
from hashlib import sha256
from itertools import product
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import re
import sys

from control import WORD
from instructions import decode

REVISION='329d5009fe33afcf6fa2cda0e52c1c1ed3d8a1d8'
SOURCE=f'https://raw.githubusercontent.com/rems-project/sail-arm/{REVISION}/arm-v8.5-a/model/'
FILES={'aarch64.sail':'9cdcf786f76223fb4bb0ca1fc52dbef3b62d7b2f3a4e22ab118935e03d4dd6bc',
       'aarch_decode.sail':'61a57876f4ac9b10849bf90bcd9bb74f6336737015cb3a5b1e1ebd85f11e6ae7'}
DEST=Path(__file__).with_name('retirements.json')
MODEL=DEST.parents[2]/'.local'/'sail-arm'/REVISION


def check(ok,reason):
    if not ok:
        raise ValueError(reason)


def source(folder,name):
    data=(folder/name).read_bytes()
    check(sha256(data).hexdigest()==FILES[name],'unadmitted Sail source '+name)
    return data.decode()


def clauses(decoder):
    """Preserve decode64 order, including earlier aliases outside the projection."""
    cases=re.findall(r'^function clause decode64 \(\((.*?) as op_code\) if SEE < (\d+)\) = \{\n(.*?)^\}',
                     decoder,re.M|re.S)
    check(len(cases)==decoder.count('function clause decode64'),'unread decode guards')
    previous=0
    for expr,index,body in cases:
        fields=[]
        for piece in expr.split(' @ '):
            if re.fullmatch('0b[01]+',piece):
                fields.append(piece[2:])
            else:
                bits=re.fullmatch(r'_ : bits\((\d+)\)',piece)
                check(bits,'unknown opcode partition')
                fields.append('.'*int(bits[1]))
        pattern=''.join(fields)
        check(len(pattern)==WORD*8 and previous<int(index),'decoder order or width')
        previous=int(index)
        yield pattern,previous,body


def inputs(bits,body):
    fields={}
    for name,width,hi,lo in re.findall(
            r'(\w+) : bits\((\d+)\) = \[?op_code\[(\d+)(?: \.\. (\d+))?\]',body):
        lo=int(lo or hi)
        check(int(hi)+1-lo==int(width) and name not in fields,'ambiguous field')
        fields[name]=bits[::-1][lo:int(hi)+1][::-1]
    return fields


@cache
def function(text,name):
    block,=re.findall(r'^function '+re.escape(name)+r' [^\n]*? = \{\n(.*?)^\}',text,re.M|re.S)
    return block


def select(body,fields):
    """Specialize explicit bit-pattern arms. No default, feature test or
    exceptional branch is evidence of ordinary instruction retirement."""
    values={}
    for expression,arms in re.findall(r'^    match (.*?) \{\n(.*?)^    \};',body,re.M|re.S):
        section=re.fullmatch(r'slice\((\w+), (\d+), (\d+)\)',expression)
        if section:
            name,pos,width=section.groups()
            bits=fields[name][::-1][int(pos):int(pos)+int(width)][::-1]
        else:
            bits=''.join(fields[k] for k in expression.split(' @ '))
        arm=re.search(r'^      0b'+bits+r' => \{\n          (\w+) = (\w+)\n      \}',arms,re.M)
        if not arm:
            return None
        values[arm[1]]=(arm[2],int(bits,2))
    return values


@cache
def selected_path(text,root,body):
    # Reject any additional statement on the path to the dispatch. In
    # particular a decoder that adds a feature/trap check is a new domain.
    lines=body.strip().splitlines()
    check(lines.pop(0)=='__unconditional = true;','conditional entry')
    args=re.fullmatch(r'    '+root+r'\(([^()]*)\)',lines.pop())
    check(args and lines.pop()=='    __PostDecode();','unknown dispatch or guard')
    while lines and re.fullmatch(r'    \w+ : (\w+) = undefined : \1;',lines[0]):
        lines.pop(0)
    while lines:
        check(re.fullmatch(r'    match [^{}]+ \{',lines.pop(0)),'unknown decoder statement')
        depth=1
        while depth:
            line=lines.pop(0)
            depth+=line.count('{')-line.count('}')
            check(depth>=0 and (depth or line=='    };'),'unclosed selector')
    formals,=re.findall(r'^function '+root+r' ([^=\n]+) = \{$',text,re.M)
    check(args[1]==formals.strip('()'),'changed execution operands')
    dispatch=function(text,root)
    if root=='system_monitors':
        check(re.fullmatch(r'\s*\w+\(ProcessorID\(\)\)\s*',dispatch),'guarded monitor')
        check(re.fullmatch(r'\s*UInt\([() @,\dA-Za-z_]+\)\s*',function(text,'ProcessorID')),
              'unknown processor identity')
    else:
        rows=dispatch.strip().splitlines()
        check(rows[0]=='match op {' and rows[-1]=='    }','guarded execution')
        check(all(r.startswith('      ') for r in rows[1:-1]),'unmodeled execution path')
    return dispatch


def project(text,root,fields):
    body=function(text,root+'_decode')
    dispatch=selected_path(text,root,body)
    values=select(body,fields)
    if values is None:
        return
    if root=='system_hints':
        # Other hints can trap, suspend or depend on architectural features.
        if values['op'][0]!='SystemHintOp_NOP':
            return
        check('SystemHintOp_NOP =>' not in dispatch and dispatch.strip().endswith('_ => ()\n    }'),
              'hint is no longer inert')
        return (),(),()
    if root=='system_monitors':
        leaf,=re.findall(r'^\s*(\w+)\(ProcessorID\(\)\)\s*$',dispatch)
        writes,=re.findall(r'^\s*(\w+) = undefined : bits\(\d+\);\s*return\(\)\s*$',function(text,leaf))
        check(writes=='__exclusive_block_address','unknown monitor state')
        return (leaf,),(writes,),()
    target=re.search(r'^      '+values['op'][0]+r' => \{\n          (\w+)\((.*?)\)\n      \}',dispatch,re.M)
    check(target and function(text,target[1]).strip()=='return()','unresolved barrier body')
    # The sequential Sail leaf is silent. Preserve the invoked action and
    # operands explicitly for the independent ordering and settlement laws.
    args=tuple(values[name] for name in target[2].split(', ') if name)
    return (target[1],*(v for v,_ in args)),(),tuple(c for _,c in args)


def derive(folder):
    text=source(folder,'aarch64.sail')
    patterns=list(clauses(source(folder,'aarch_decode.sail')))
    records={}
    order=[(re.compile(p),i) for p,i,_ in patterns]
    with decode() as llvm:
        for pattern,index,body in patterns:
            arm=re.search(r'    (system_(?:barriers|hints|monitors))_decode\((.*?)\)\s*$',body)
            if not arm:
                continue
            root=arm[1]
            header,*extract,invoke=body.strip().splitlines()
            check(header==f'SEE = {index};' and invoke.strip()==arm[0].strip(),
                  'unmodeled instruction guard')
            check(all(re.fullmatch(r'    \w+ : bits\(\d+\) = (?:\[op_code\[\d+\]\]|op_code\[\d+ \.\. \d+\]);',line)
                      for line in extract),'unmodeled decoder statement')
            for digits in product('01',repeat=pattern.count('.')):
                it=iter(digits)
                bits=''.join(next(it) if ch=='.' else ch for ch in pattern)
                first=next(i for p,i in order if p.fullmatch(bits))
                if first!=index:
                    continue
                fields=inputs(bits,body)
                check(list(fields)==arm[2].split(', '),'decoder port mismatch')
                effects=project(text,root,fields)
                if effects is None:
                    continue
                word=int(bits,2)
                operation,=llvm(word.to_bytes(WORD,'little'),0)
                # Numeric barrier options include reserved aliases. This
                # projection admits only named scopes and the default ISB.
                if root=='system_barriers' and '#' in operation:
                    continue
                event,writes,ports=effects
                check(word not in records,'ambiguous effect')
                records[word]=dict(clause=index,instruction=operation,event=event,writes=writes,ports=ports)
    # Bind the common entry condition without asserting anything about
    # BTI, privileged state, trap delivery or the actual branch history.
    post=function(text,'__PostDecode')
    target=re.fullmatch(r'\s*if (.+) then \{\s*(\w+)\(\)\s*\}\s*',post)
    check(target,'changed post-decode authority')
    gate=dict(predicate=target[1],requires=target[2],
              definition=sha256(function(text,target[2]).encode()).hexdigest())
    return dict(revision=REVISION,sources=FILES,postDecode=gate,words=records)


def render(folder):
    return json.dumps(derive(folder),sort_keys=True,indent=2)+'\n'


def prepare():
    MODEL.mkdir(parents=True,exist_ok=True)
    for name in FILES:
        if not (MODEL/name).exists():
            with TemporaryDirectory(dir=MODEL) as tmp:
                directory=Path(tmp)
                subprocess.run(['curl','-fsSL',SOURCE+name,'-o',directory/name],check=True)
                source(directory,name)
                (directory/name).replace(MODEL/name)


def verify():
    prepare()
    check(render(MODEL).encode()==DEST.read_bytes(),'different Sail retirement relation')


if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--emit',action='store_true',help='emit the relation for review on stdout')
    args=parser.parse_args()
    if args.emit:
        prepare()
        sys.stdout.write(render(MODEL))
    else:
        verify()

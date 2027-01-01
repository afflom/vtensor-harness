"""Project the Desktop equation compiler without importing its host runtime."""
import argparse
import ast
from pathlib import Path


def extract(source,names):
    lines=source.splitlines()
    items={}
    for node in ast.parse(source).body:
        key=getattr(node,'name',None)
        if isinstance(node,ast.Assign) and len(node.targets)==1:
            key=getattr(node.targets[0],'id',None)
        if key in names:
            if key in items:raise ValueError(('duplicate definition',key))
            items[key]='\n'.join(lines[node.lineno-1:node.end_lineno])
    return '\n'.join(items[k] for k in names)


def sources(src):
    def read(name):
        return (src/name).read_text()
    registers=read('register_laws.py')
    shared='\n\n'.join(['"""Typed equation constructors shared with the Prism Desktop trace lowering."""\n'
                        'import re\nfrom families import require',
                        extract(registers,['INFIX','PORTS','Outside']),
                        extract(registers,['schema']),extract(registers,['constructor_for'])+'\n',
                        extract(registers,['theorem']),extract(read('display_proof.py'),['expression'])])
    yield 'trace_terms.py',shared+'\n'
    yield 'Trace.lean',read('Trace.lean')
    for name in ['conditions.py','trace_laws.py']:
        unit=read(name).replace('from register_laws import ','from trace_terms import ')
        unit=unit.replace('from display_proof import expression','from trace_terms import expression')
        unit=unit.replace('import display_proof','import proof_kernel')
        yield name,unit.replace('display_proof.check_kernel','proof_kernel.check_kernel')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('desktop_tests',type=Path)
    parser.add_argument('--emit',type=Path,help='write to a fresh directory for review')
    args=parser.parse_args()
    if args.emit:args.emit.mkdir()
    for name,text in sources(args.desktop_tests):
        if args.emit:
            (args.emit/name).write_text(text)
        elif (Path(__file__).parent/name).read_text()!=text:
            raise ValueError(('different trace compiler',name))
        print(name)

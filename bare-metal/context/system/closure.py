"""Conservative local Python import closure of the physical constructor."""
import ast
import json
from pathlib import Path


def inputs():
    base=Path(__file__).resolve().parents[1]
    local={}
    for folder in ('system','tests'):
        for path in (base/folder).glob('*.py'):
            local.setdefault(path.stem,[]).append(path)
    reached=set()
    pending=[base/'system/construct.py']
    while pending:
        path=pending.pop()
        if path in reached:
            continue
        reached.add(path)
        for node in ast.walk(ast.parse(path.read_bytes())):
            if isinstance(node,ast.Import):
                names=[alias.name for alias in node.names]
            elif isinstance(node,ast.ImportFrom):
                names=[node.module]
            else:
                continue
            for name in names:
                if name in local:
                    dependency,=local[name]
                    pending.append(dependency)
    return sorted([str(path.relative_to(base)) for path in reached if path.parent.name=='tests']+['tests/Trace.lean'])


if __name__=='__main__':
    print(json.dumps(inputs()))

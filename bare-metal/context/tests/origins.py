"""Inventory Rust definitions and verify exclusive ownership of compiled methods."""
from collections import Counter, defaultdict
from pathlib import Path
import argparse
import json
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]


def packages(work, *flags):
    data = subprocess.check_output(['cargo','metadata','--offline','--format-version','1',*flags],
                                   cwd=work)
    return [p for p in json.loads(data)['packages'] if p['source'] is not None]


def compile_reader(work):
    # Use the project's pinned parser and checksum closure. Keep the
    # verifier outside both product dependency graphs and both binaries.
    deps = packages(root, '--locked')
    manifest = ['[workspace]', '[package]', 'name="origins"', 'version="0.0.0"',
                'edition="2021"', 'publish=false', '[dependencies]']
    for name, features in [('syn',['full','visit']),('proc-macro2',['span-locations'])]:
        version, = [p['version'] for p in deps if p['name']==name]
        manifest.append(name+'={version="='+version+'",features='+json.dumps(features)+'}')
    (work/'Cargo.lock').write_bytes((root/'Cargo.lock').read_bytes())
    (work/'Cargo.toml').write_text('\n'.join(manifest)+'\n')
    (work/'src').mkdir()
    (work/'src/main.rs').write_bytes((root/'tests/origins.rs').read_bytes())
    admitted = {p['id'] for p in deps}
    for package in packages(work):
        if package['id'] not in admitted:
            raise ValueError(('unverified parser dependency',package['id']))
    subprocess.run(['cargo','build','--quiet','--frozen','--target-dir',work/'target'],
                   cwd=work,check=True)
    return work/'target/debug/origins'


def parse(executable, paths):
    text = subprocess.check_output([executable,*sorted(paths)],cwd=root,text=True)
    rows = []
    for line in text.splitlines():
        file, start, end, kind, receiver, name = line.split('\t')
        rows.append(dict(file=file,start=int(start),end=int(end),kind=kind,
                         receiver=receiver,name=name))
    return rows


def verify(rows,modules):
    # Link a graph name to its parsed receiver in the admitted projection.
    # Any other declaration of the same pair is an additional producer.
    owners = defaultdict(list)
    includes = defaultdict(list)
    for row in rows:
        origin = row['file']
        if row['kind']=='function' and origin in ('src/selection.rs','.local/system/winner.rs'):
            owners['selection',row['name']].append(origin)
        if row['kind']=='method':
            owners[row['receiver'],row['name']].append(origin)
        if row['kind']=='include':
            target = (root/origin).parent/row['name']
            includes[target.resolve()].append(origin)
    protected = {}
    for unit, graphs in modules.items():
        if len(includes[(root/unit).resolve()])!=1:
            raise ValueError(('missing or duplicate projection inclusion',unit))
        for name in graphs:
            found = [pair for pair, files in owners.items() if pair[1]==name and unit in files]
            if len(found)!=1 or owners[found[0]]!=[unit]:
                raise ValueError(('nonexclusive method',unit,name,found))
            protected[found[0]]=unit
    return protected


def audit(work, inventory):
    reader = compile_reader(work)
    groups = json.loads((root/'checks/boundary.json').read_bytes())
    sources = {}
    for label, group in groups.items():
        for name in group['sources']:
            if name.endswith('.rs'):
                sources[name.replace('sdk/','.local/')]=label
    execution=json.loads((root/'system/decoder.json').read_bytes())['admission']['prismModel']['facets']['desiredState']['execution']
    rules=execution['equivalence']['substitutions']
    units={'.local/system/'+name+'.rs':rules[rule]['domain']['graphs']
           for name,rule in [('frontier','frontier'),('machine','walk')]}
    units['.local/system/winner.rs']={'winner':rules['frontier']['domain']['readout']['rank']}
    for unit in units:
        sources[unit]='generated'
    rows=parse(reader,sources)
    protected=verify(rows,units)
    extra=dict(file='src/selection.rs',kind='function',name='winner')
    try:
        verify([*rows,extra],units)
    except ValueError as failure:
        if failure.args[0][0]!='nonexclusive method':
            raise
    else:
        raise ValueError('duplicate free function')
    for row in rows:
        row['boundary']=sources[row['file']]
    # Whitespace, annotations, paths and raw identifiers cannot hide an
    # additional implementation. Unrelated receivers can share a name.
    fixture=work/'mutation.rs'
    fixture.write_text('\n'.join('#[cfg(any())] impl crate::'+owner+
        ' { pub(crate) fn /* split */ r#'+name+' (&self) {} }'
        for owner,name in protected))
    changes=parse(reader,[str(fixture)])
    if len(changes)!=len(protected):
        raise ValueError('incomplete negative projection coverage')
    for extra in changes:
        try:
            verify([*rows,extra],units)
        except ValueError as failure:
            if failure.args[0][0]!='nonexclusive method':
                raise
        else:
            raise ValueError(('unrejected projection substitution',extra))
        verify([*rows,dict(extra,receiver='Unrelated')],units)
    if inventory:
        print(json.dumps(dict(boundaries=groups,definitions=rows),indent=2))
    else:
        counts=Counter(r['kind'] for r in rows if r['boundary'] not in ('generated','sdk'))
        pinned=Counter(r['kind'] for r in rows if r['boundary']=='sdk')
        print('Verified',len(protected),'exclusive graph methods and',len(changes),'syntax substitutions')
        print('Rust inventory across',len(sources)-len(units),'source inputs',dict(counts),'pinned SDK',dict(pinned))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--inventory',action='store_true')
    with tempfile.TemporaryDirectory() as folder:
        audit(Path(folder),parser.parse_args().inventory)

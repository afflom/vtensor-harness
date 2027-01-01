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
        if row['kind'] in ('include','module'):
            target = (root/origin).parent/row['name']
            includes[target.resolve()].append(origin)
    protected = {}
    for unit, graphs in modules.items():
        if len(includes[(root/unit).resolve()])!=1:
            raise ValueError(('missing or duplicate projection inclusion',unit))
        for name in graphs:
            found = [pair for pair,files in owners.items()
                     if (pair if isinstance(name,tuple) else pair[1])==name and unit in files]
            if len(found)!=1 or owners[found[0]]!=[unit]:
                raise ValueError(('nonexclusive method',unit,name,found))
            protected[found[0]]=unit
    return protected


def audit(work, inventory, linked):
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
           for name,rule in [('frontier','frontier'),('machine','walk'),('resolution','products'),('residency','residency'),('ancestry','ancestry')]}
    units['.local/system/winner.rs']={'winner':rules['frontier']['domain']['readout']['rank']}
    # Inspect every Rust unit available to the current build. Plan and
    # byte verification are independent gates in the comparison suite.
    # Source-only qualification has no vocabulary or block image.
    from compiler_inputs import staged
    from series import current
    generated=staged(current(),linked)
    if not set(units)<=generated:
        raise ValueError(('unstaged demand projections',set(units)-generated))
    for unit in generated:
        sources[unit]='generated'
    rows=parse(reader,sources)
    if linked:
        known={(root/k).resolve() for k in sources}
        for row in rows:
            if row['kind'] in ('include','module'):
                location=((root/row['file']).parent/row['name']).resolve()
                if location not in known:
                    raise ValueError(('unclassified linked Rust input',row))
    # A physical substitution may introduce a second impl in a unit.
    # Recover receiver-qualified ownership from the admitted predecessor.
    # Keep the original graph exclusive and protect every derived method,
    # including methods with the same spelling on different receivers.
    if 'observation' in rules:
        unit='.local/system/frontier.rs'
        receipt=json.loads((current()/'continuation.json').read_bytes())
        parent=receipt['witness']['delivery']['before']
        prior,=[p.parent for p in (root/'checks').glob('*/continuation.json')
                if json.loads(p.read_bytes())['artifacts'].get(unit)==parent]
        source=work/'before.rs'
        source.write_text(json.loads((prior/'recording.json').read_bytes())[unit])
        def members(entries,file):
            return {(r['receiver'],r['name']) for r in entries if r['file']==file and r['kind']=='method'}
        admitted=members(parse(reader,[str(source)]),str(source))
        actual=members(rows,unit)
        if not admitted <= actual or {name for _,name in admitted}!=set(units[unit]):
            raise ValueError('lost projection receiver')
        units[unit]=actual
    # A substitution owning a generated unit owns all its methods. Use
    # parsed receiver identities, even for methods repeated on other types.
    for rule in rules.values():
        if not isinstance(rule,dict):
            continue
        if {'adapter','unit','projection'} <= rule.keys():
            readers,outputs=[rule['adapter']],[rule['unit']]
        elif {'bindings','projections'} <= rule.keys():
            readers,outputs=rule['bindings'],rule['projections']
        else:
            continue
        if not readers or not outputs or not set(readers)<=sources.keys():
            raise ValueError(('unbound generated adapter',readers))
        for unit in outputs:
            methods = {(row['receiver'],row['name']) for row in rows
                       if row['file']==unit and row['kind']=='method'}
            if unit not in generated or unit in units or not methods:
                raise ValueError(('ambiguous or empty generated adapter',unit))
            units[unit]=methods
    protected=verify(rows,units)
    # An explicit module path can introduce a second instance without a
    # second include! or a second definition in the original file.
    alias=work/'alias.rs'
    alias.write_text('\n'.join('#[path = '+json.dumps(str(root/unit))+'] mod copy_'+str(i)+';'
                               for i,unit in enumerate(units)))
    duplicated=parse(reader,[str(alias)])
    if len(duplicated)!=len(units):
        raise ValueError('unexamined module alias')
    for copy in duplicated:
        try:
            verify([*rows,copy],units)
        except ValueError as failure:
            if failure.args[0][0]!='missing or duplicate projection inclusion':
                raise
        else:
            raise ValueError(('unrejected duplicate module',copy))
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
        print('Rust inventory across',len(sources)-len(generated),'source inputs and',len(generated),'staged modules',dict(counts),'pinned SDK',dict(pinned))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--inventory',action='store_true')
    parser.add_argument('--linked',action='store_true',help='require complete include and explicit module paths')
    args=parser.parse_args()
    with tempfile.TemporaryDirectory() as folder:
        audit(Path(folder),args.inventory,args.linked)

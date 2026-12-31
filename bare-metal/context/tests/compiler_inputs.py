"""Reconcile Cargo's actual project inputs with admitted sources and projected data."""
from hashlib import file_digest, sha256
import json
import os
from pathlib import Path
import shlex

base = Path(__file__).resolve().parents[1]
plan = '.local/system/'
# Physical linker products are outside the type of a restored continuation.
# A compatible type alone cannot authorize an executable substitution.
products = {
    'activation.rs': 'activation identities and continuation guard',
    'catalog.rs': 'bound operands, shared layout and workspace',
    'dispatch.rs': 'dispatcher and release bindings',
    'linked.rs': 'coefficient coordinate table',
    'stages.rs': 'ordered physical stages',
    'image.pages': 'immutable page directory',
    'virt.ld': 'address map',
}
binaries = {'guest':'target/aarch64-unknown-none/release/prism-image',
            'native':'target/release/prism-chat'}


def require(ok, reason):
    if not ok:
        raise ValueError('compiler inputs: '+reason)


def read(path):
    return json.loads(path.read_bytes())


def digest(path):
    with path.open('rb') as stream:
        return file_digest(stream,'sha256').hexdigest()


def inventory(folder):
    receipt = read(folder/'continuation.json')
    bindings = receipt['artifacts']
    projected = {name for name in bindings if name.startswith(plan)}
    sources = {name for name in bindings if name.startswith('src/')}
    declared = {path for boundary in read(base/'checks/boundary.json').values()
                for path in boundary['sources'] if path.endswith('.rs')
                and path.startswith(('src/','../src/'))}
    require(sources == {name for name in declared if name.startswith('src/')},
            'declarations disagree with continuation inputs')
    physical = {plan+name for name in products}
    sdk = {'.local/'+name:key for name,key in read(base/'checks/generated.json').items()}
    require(not (projected & physical) and not ((projected | physical) & sdk.keys()),
            'ambiguous projection')
    return declared, projected | physical, sdk


def staged(folder, linked):
    _, projected, _ = inventory(folder)
    permitted = {path for path in projected if path.endswith('.rs')}
    found = {str(p.relative_to(base)) for p in (base/plan).rglob('*.rs')}
    require(found <= permitted, 'unissued Rust '+str(sorted(found-permitted)))
    if linked:
        require(found == permitted, 'missing Rust '+str(sorted(permitted-found)))
    return found


def dependencies(binary, line):
    # Cargo's per-target .d is one make rule. Reject additional rules,
    # unresolved names, duplicates and paths that escape the project grant.
    rule, = line.splitlines()
    target, values = rule.split(': ',1)
    output, = shlex.split(target)
    require(Path(output) == binary, 'foreign output')
    paths = [Path(name) for name in shlex.split(values)]
    require(paths and all(p.is_absolute() and p.resolve(strict=True) == Path(os.path.abspath(p)) for p in paths),
            'noncanonical source')
    inputs = {os.path.relpath(name,base) for name in paths}
    require(len(inputs) == len(paths), 'duplicate source')
    return inputs


def check_inputs(inputs, permitted):
    require(inputs <= permitted, 'unclassified input '+str(sorted(inputs-permitted)))


def check(folder, receipt, targets):
    declared, projected, sdk = inventory(folder)
    expected = declared | projected | sdk.keys()
    require(set(receipt) == {'firmware','surface','inputs','physical'}, 'unexpected receipt')
    require(receipt['firmware'] == read(folder/'result.json')['candidate']['firmware']
            and receipt['surface'] == read(folder/'continuation.json')['surfaceId'],
            'different executable authority')
    require(receipt['physical'].keys() == {plan+name for name in products}, 'incomplete physical grant')
    for name,key in receipt['physical'].items():
        require(len(bytes.fromhex(key)) == sha256().digest_size, 'physical identity')
    require(receipt['inputs'].keys() == binaries.keys(), 'missing consumer')
    for label, names in receipt['inputs'].items():
        require(names and names == sorted(set(names)), 'invalid input relation')
        check_inputs(set(names),expected)
    if targets:
        staged(folder,True)
        for name,key in receipt['physical'].items():
            require(digest(base/name) == key, 'changed '+name)
        for target in targets:
            actual = demand(target)
            require(actual == receipt['inputs'][target], 'changed '+target+' dependencies')
            for name in set(actual) & sdk.keys():
                require(digest(base/name) == sdk[name], 'substituted SDK operand '+name)
        guest = (base/binaries['guest']).read_bytes()
        kernel = base/'image/kernel.elf'
        require(digest(kernel) == receipt['firmware'] and kernel.read_bytes().startswith(guest)
                and guest, 'unbound guest')
    used = set().union(*receipt['inputs'].values())
    print('Reconciled',len(used),'project inputs with',len(receipt['inputs']),'consumer lists,',
          len(set.intersection(*map(set,receipt['inputs'].values()))),'shared')


def demand(label):
    binary = base/binaries[label]
    return sorted(dependencies(binary,binary.with_suffix('.d').read_text()))


def record(folder):
    receipt = dict(firmware=read(folder/'result.json')['candidate']['firmware'],
                   surface=read(folder/'continuation.json')['surfaceId'],
                   inputs={label:demand(label) for label in binaries},
                   physical={plan+name:digest(base/plan/name) for name in sorted(products)})
    check(folder,receipt,binaries)
    with (folder/'compiler-inputs.json').open('x') as stream:
        print(json.dumps(receipt,indent=2),file=stream)


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path)
    parser.add_argument('--record',action='store_true')
    args = parser.parse_args()
    if args.record:
        record(args.folder)
    else:
        check(args.folder,read(args.folder/'compiler-inputs.json'),binaries)

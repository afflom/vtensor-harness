"""Enumerate source trust boundaries. File attribution is not semantic proof."""
from collections import Counter
from pathlib import Path
from hashlib import sha256
import json
import sys
import subprocess
import os

root = Path(__file__).resolve().parents[1]
groups = json.loads((root/'checks/boundary.json').read_text())
obligations = {'relationship', 'effects', 'precision', 'depends', 'evidence', 'sources'}
actual = {str(p.relative_to(root)) for directory in ['src', 'system', 'examples']
          for p in (root/directory).rglob('*')
          if p.suffix in {'.rs','.mjs','.py','.sh','.patch','.ld','.S','.s','.c','.h'}}
actual.update(json.loads(subprocess.check_output([sys.executable,'-B','system/closure.py'],cwd=root)))
actual.add('tests/retirements.json')
actual.update(['../src/boot.rs', 'tests/notifications.rs', 'index.py', 'inputs.py'])
actual.update('sdk/'+name for name in json.loads((root/'checks/generated.json').read_text())
              if name.endswith('.rs'))
# Include the actual compiler and relation inputs even in a relocated build.
harness = Path(os.environ.get('HARNESS',root.parents[1])).resolve()
external = json.loads(subprocess.check_output(
    ['node','--input-type=module','-e',
     "import {inputs} from './system/holds.mjs'; console.log(JSON.stringify(inputs))"], cwd=root))
for name in external:
    path = (harness/name).resolve(strict=True)
    if not path.is_relative_to(harness) or not path.is_file():
        raise ValueError(('unbound harness input',name))
    actual.add('harness/'+name)
counts = Counter()
for group, contract in groups.items():
    if set(contract) != obligations or not all(contract.values()):
        raise ValueError(('incomplete boundary', group))
    for test in contract['evidence']:
        if not (root/test).is_file():
            raise ValueError(('missing evidence program', test))
    counts.update(contract['sources'])
if actual != set(counts) or max(counts.values()) != 1:
    raise ValueError(('unclassified, obsolete or ambiguous source', sorted(actual ^ set(counts)),
                      [name for name,n in counts.items() if n != 1]))
platform = json.loads((root/'system/board.json').read_text())['admission']['prismModel']['facets']['desiredState']['execution']
if any((root/'examples').rglob('*.rs')):
    raise ValueError('workload Rust source outside the frame algebra')
if sha256((root/'tests/notifications.rs').read_bytes()).hexdigest() != platform['notificationTest']:
    raise ValueError('unbound test guest')
print('Classified',len(actual),'executable inputs across',len(groups),'trust boundaries',file=sys.stderr)

# A source digest alone would admit a newly hand-coded scalar evaluator.
# Keep this ABI module import-only. The old interpreter belongs to tests.
bindings = [line.strip() for line in (root/'src/math.rs').read_text().splitlines()
            if line.strip() and not line.lstrip().startswith('//')]
if bindings != ['use crate::law;', 'include!("../.local/math.rs");',
                'include!("../.local/system/scalars.rs");']:
    raise ValueError('unadmitted scalar implementation')
for path in (root/'src').glob('*.rs'):
    source = path.read_text()
    if any(token in source for token in ['scalar_oracle', 'reference_log_', 'softplus::',
                                          'circular_prepare::', 'law::rotary_', 'law::frequency(']):
        raise ValueError(('bypassed numerical graph', path.name))

# Check the ABI handoff independently of the provider root. The trust
# boundary still includes row delivery, storage ownership and dispatch.
for path, extension in [('decode', 'stream'), ('context', 'pull'), ('selection', 'suffix')]:
    source = (root/'src'/(path+'.rs')).read_text()
    if source.count('include!("../.local/system/'+extension+'.rs");') != 1:
        raise ValueError(('missing numerical compiler product', extension))
    for bypass in ('law::attenuation', 'law::mass(', 'law::attend(', 'law::attention_output',
                   'mapped::attention(', 'mapped::readout(', 'score::coordinate', 'score::head',
                   'ATTENTION_TOP /', 'fn query_start('):
        if bypass in source:
            raise ValueError(('bypassed stream lowering', path, bypass))

# Sequence construction, width selection, work confirmation and feedback
# belong to the causal product graph. The independent reader covers the
# complete extracted methods and checks the rest of the caller bytewise.
consumer=(root/'src/decode.rs').read_text()
if consumer.count('include!("../.local/system/frontier.rs");')!=1:
    raise ValueError('missing sequence projection')
if (root/'src/selection.rs').read_text().count('include!("../.local/system/winner.rs");')!=1:
    raise ValueError('missing ordered observation')
paths=(root/'src/paths.rs').read_text()
if paths.count('include!("../.local/system/ancestry.rs");')!=1 or 'impl<T>' in paths:
    raise ValueError('independent ancestry implementation')
store=(root/'src/reuse.rs').read_text()
if store.count('include!("../.local/system/residency.rs");')!=1 or 'impl Products {' in store:
    raise ValueError('independent shared store implementation')
adapter=(root/'src/products.rs').read_text()
if adapter.count('include!("../.local/system/resolution.rs");')!=1:
    raise ValueError('missing demand resolution')
for token in ('.products.get::<', '.products.retain(', '.products.settle(', 'missing.extend_from_slice('):
    if token in adapter:
        raise ValueError(('independent product resolution',token))
# tests/origins.py checks method ownership across all parsed receiver types.
# These additional checks exclude lowered operations from the adapter.
for token in ('paths.resolve(', 'paths.terminal(', 'self.restore_path(', 'self.generate(', 'context::batch(',
              'h.repeat(STREAMS)', 'self.traverse(', 'pending.split_at(', 'selection::winner(', 'Operator::Observation('):
    if token in consumer:
        raise ValueError(('independent frontier instruction',token))

# Indexed traversal belongs to admitted ordered products. The provider
# still owns the individual numerical calls. Check the declared boundary
# as well as the inverse projection and emitted statement tests.
for path in [*(root/'src').glob('*.rs'), *(root/'system').glob('*.mjs')]:
    source = path.read_text()
    for bypass in ('fn traverse(', 'fn restore_path(', 'fn prepare_attention<',
                   'fn advance_state<', 'Phase::domain(', '.state.apply('):
        if bypass in source:
            raise ValueError(('independent sequence traversal', path, bypass))

# Product constructors belong to the admitted lowering. Direct writes
# would introduce an independent state schema in the numerical producer.
for path in (root/'src').glob('*.rs'):
    source = path.read_text()
    for bypass in ('Change::', '.conditioning.push(', '.stages.push('):
        if bypass in source:
            raise ValueError(('unverified state construction',path,bypass))

if (root/'src/decode.rs').read_text().count('include!("../.local/system/heads.rs");') != 1:
    raise ValueError('missing head relation')
for path in ('system/capture.patch', 'src/correction.rs'):
    if (root/path).exists():
        raise ValueError(('duplicate recurrence definition', path))
for path in (root/'src').glob('*.rs'):
    source = path.read_text()
    for bypass in ('law::decay(', 'h % GROUPS', 'log_decay: &logs', 'd.key', 'evolve::<', 'capture_delta('):
        if bypass in source:
            raise ValueError(('bypassed evolution lowering', path, bypass))

coefficient = (root/'src/coefficients.rs').read_text()
if coefficient.count('include!("../.local/system/residues.rs");') != 1:
    raise ValueError('missing residue program')
for name in ('coefficients', 'packed', 'host_rows'):
    source = (root/'src'/(name+'.rs')).read_text()
    for bypass in ('fn residues<', 'fn residue_product<', 'KIND == Q6_K', 'fn planes<'):
        if bypass in source:
            raise ValueError(('bypassed residue lowering', name, bypass))

# The arena binds page ownership. The admitted demand graph owns pricing.
arena = (root/'src/arena.rs').read_text()
if arena.count('include!("../.local/system/costs.rs");') != 1:
    raise ValueError('missing placement program')
for bypass in ('fn width(', 'fn prefix(', 'self.schedules', 'self.spans.entry(', 'transfer_cost('):
    if bypass in arena:
        raise ValueError(('unadmitted placement decision', bypass))

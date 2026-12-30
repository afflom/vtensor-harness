"""Enumerate source trust boundaries. File attribution is not semantic proof."""
from collections import Counter
from pathlib import Path
from hashlib import sha256
import json
import sys

root = Path(__file__).resolve().parents[1]
groups = json.loads((root/'checks/boundary.json').read_text())
obligations = {'relationship', 'effects', 'precision', 'depends', 'evidence', 'sources'}
actual = {str(p.relative_to(root)) for directory in ['src', 'system', 'examples']
          for p in (root/directory).rglob('*')
          if p.suffix in {'.rs','.mjs','.py','.sh','.patch','.ld','.S','.s','.c','.h'}}
actual.update(['../src/boot.rs', 'virt.ld', 'tests/notifications.rs', 'index.py', 'inputs.py'])
actual.update('sdk/'+name for name in json.loads((root/'checks/generated.json').read_text())
              if name.endswith('.rs'))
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
for name in ['signal','linear','integral']:
    x = json.loads((root/f'examples/{name}.json').read_text())['admission']['prismModel']['facets']['desiredState']['execution']
    platform = json.loads((root/'system/board.json').read_text())['admission']['prismModel']['facets']['desiredState']['execution']
    digest = sha256((root/'examples'/(x['capability']+'.rs')).read_bytes()).hexdigest()
    if digest != x['frameSha256'] or digest != platform['frames'][x['frame']]:
        raise ValueError(('frame grant divergence', name))
if sha256((root/'tests/notifications.rs').read_bytes()).hexdigest() != platform['notificationTest']:
    raise ValueError('unbound test guest')
print('Classified',len(actual),'executable inputs across',len(groups),'trust boundaries',file=sys.stderr)

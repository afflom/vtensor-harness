"""Stage only the pinned sources and metadata needed for offline trace checks."""
from pathlib import Path
import hashlib
import json
import shutil
from plan import base, layout, out, plan, link_adapters
from index import harness
from audit import audit
from model import admitted_provider

_, lifecycle = admitted_provider()
sources = base.parent / 'inputs'
plan.mkdir(parents=True, exist_ok=True)
for name, digest in json.loads((base/'checks/generated.json').read_text()).items():
    # The tokenizer tables are compiled from the admitted GGUF header.
    if name.endswith('.bin') and not name.startswith('products/'):
        continue
    source = sources / name
    if not source.is_file():
        source = harness / 'prism' / name
    if hashlib.sha256(source.read_bytes()).hexdigest() != digest:
        raise ValueError('compiled input differs from the pinned release: ' + name)
    (out / name).parent.mkdir(exist_ok=True, parents=True)
    shutil.copyfile(source, out / name)

for name in ('operands.json', 'system/stages.json', 'system/activation.rs'):
    shutil.copyfile(sources / name, out / name)
graph = layout()
audit(graph, json.loads((out/'operands.json').read_text())['operands'])
(plan/'graph.json').write_text(json.dumps(graph, separators=(',', ':')))

# Compare the same linked operations as the firmware with the pinned SDK.
(plan/'lifecycle.rs').write_bytes(lifecycle)
link_adapters()

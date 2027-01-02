"""Project the checked decoder schedule onto the committed operand inventory."""
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / 'bare-metal/context/system'))
import plan
from audit import audit
from media import encode

# plan.layout normally receives compiler output. Read the identical frozen
# inputs directly. There is no target build, firmware or mutable .local tree.
plan.out = root / 'bare-metal/inputs'
graph = plan.layout()
inventory = json.loads((plan.out / 'operands.json').read_bytes())
count, _, size = audit(graph, inventory['operands'])
volume = json.loads((root / 'prism/volume/pin.json').read_bytes())['volume']
if count != volume['operands'] or size != volume['bytes']:
    raise ValueError('Different operand inventory')
sys.stdout.buffer.write(encode({k: graph[k] for k in ('sources', 'regions')}))

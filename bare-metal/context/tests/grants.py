"""Try to forge or duplicate device authority at the generated Rust ABI."""
from pathlib import Path
import json
from tempfile import TemporaryDirectory
import subprocess

tests = Path(__file__).resolve().parent
fixture = "include!(" + json.dumps(str(tests/"interrupts.rs")) + ");"
# Include a positive expression so a missing generated include or broken
# fixture can never be interpreted as a successful negative test.
cases = [
    ('let grant = irq::route(base, line, mode); irq::wait(&grant);', None),
    ('let _ = irq::Grant { line, address: base };', 'E0451'),
    ('let mut g = irq::worker(); g.address = base;', 'E0616'),
    ('irq::wait(line);', 'E0308'),
    ('irq::wait(&irq::worker(), || {});', 'E0061'),
    ('irq::route(base, line, mode, |_| {});', 'E0061'),
    ('let grant = irq::route(base, line, mode); let _a = grant; let _b = grant;', 'E0382'),
]
for operation, expected in cases:
    source = fixture + '\nfn consumer(base:usize,line:u32,mode:usize){'+operation+'}\n'
    with TemporaryDirectory() as directory:
        result = subprocess.run(['rustc', '--edition=2021', '--test', '--emit=metadata',
                                 '--error-format=json', '--out-dir', directory, '-'],
                                input=source, cwd=tests, capture_output=True, text=True)
    errors = [row['code']['code'] for line in result.stderr.splitlines()
              if (row := json.loads(line))['level']=='error' and row.get('code')]
    if bool(result.returncode) != bool(expected) or errors != ([] if expected is None else [expected]):
        raise ValueError((operation, expected, errors, result.stderr))
print('Verified the bound consumer and rejected',len(cases)-1,'invalid uses of interrupt authority')

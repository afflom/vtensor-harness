"""Check startup, a reset, rejection at ingress, and tampered system state."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess,sys,resource,json
dest=Path(sys.argv[1]).resolve()
root=Path(__file__).resolve().parent.parent
binary=dest/'prism-chat'
ram=(root/'checks/ram.mib').read_text().strip()
ctx=json.loads((root/'checkpoint.json').read_text())['context']
def launch(args,body):
    return subprocess.run([binary,'--trace','--ram',ram,*args],input=body,capture_output=True,text=True)
r=launch(['--tokens',str(ctx)],'/new\nHello\n/quit\n')
if r.returncode or 'New conversation.' not in r.stderr or 'Rejected: generation request outside model context' not in r.stderr or 'state Cold' not in r.stderr or 'prediction ' in r.stderr:raise RuntimeError(r.stderr)
print('Native reset, context rejection and shutdown verified.')
resource.setrlimit(resource.RLIMIT_CORE,(0,0))
with TemporaryDirectory() as t:
    t=Path(t)
    image=t/'prism.img'
    image.symlink_to(dest/'prism.img')
    state=bytearray((dest/'prism-prefix.bin').read_bytes())
    state[-1]^=1
    (t/'prism-prefix.bin').write_bytes(state)
    r=launch(['--image',image],'')
    if not r.returncode or 'unverified system state' not in r.stderr:raise RuntimeError(r.stderr)
    print('Native refused an altered system prefix before the first message.')

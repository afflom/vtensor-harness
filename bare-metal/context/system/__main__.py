"""Text chat with a single bare-metal Prism board. Conversation stays in that VM."""
import argparse,sys,zipfile
from pathlib import Path
archive=Path(sys.argv[0]).resolve()
from boot import serve, REBOOT
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('prompts',nargs='*',help='Successive turns. Omit to chat interactively. /reboot starts a fresh board with the same sealed weights.')
p.add_argument('--tokens',type=int,help='Optional generation budget per turn.')
p.add_argument('--ram',type=int,required=True,help='RAM to attach to the VM in MiB.')
p.add_argument('--trace',action='store_true',help='Write the board receipts to stderr.')
scope=p.add_mutually_exclusive_group()
scope.add_argument('--session',type=Path,help='Open or create a private Prism context file. Commit on clean exit.')
scope.add_argument('--raw',action='store_true',help='Each line is an independent unformatted completion.')
v=p.parse_args()
if v.trace:
    import logging
    events=logging.getLogger('prism.projections')
    events.setLevel(logging.INFO)
    events.propagate=False
    events.addHandler(logging.StreamHandler(sys.stderr))
if v.tokens is not None and v.tokens<1:p.error('positive token count required')
def interactive():
    while True:
        if sys.stdin.isatty():print('You > ',file=sys.stderr,end='',flush=True)
        line=sys.stdin.buffer.readline()
        if not line:break
        yield line.decode('utf8').rstrip('\r\n')
def requests():
    for text in v.prompts or interactive():
        if text=='/quit':return
        if text=='/reboot':
            yield REBOOT
            continue
        if text=='/new':
            yield b'',1
            continue
        if not text.strip():continue
        if sys.stdin.isatty():print('Prism > ',file=sys.stderr,end='',flush=True)
        yield text.encode('utf8'),v.tokens or 0
with zipfile.ZipFile(archive) as z:
    stamp=z.read('identity').decode('ascii').strip()
    firmware=(z.read('firmware'),z.read('firmware.sha256').decode())
    prefix=b'' if v.raw else z.read('prefix')
if not serve(archive.with_name('prism.img'),stamp,v.ram,requests(),firmware,prefix,v.trace,v.session,v.raw):sys.exit(1)

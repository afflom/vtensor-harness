"""The guest owns the contents of its context block device.
The launcher stages a sparse copy, then publishes only a clean guest commit.
"""
import contextlib, fcntl, os, shutil, struct, subprocess, tempfile
from pathlib import Path

SECTOR=512
ROOT=struct.Struct('<QQ32s')
MAGIC=b'PrismContext\x01'
FOOTER=struct.Struct(f'<{len(MAGIC)}sQQ32s')

class Context:
    def __init__(self,path,target):
        self.path=path
        self.target=target
        self.record=None
        self.root=ROOT.pack(0,0,bytes(32))
        if target is not None and (target.exists() or target.is_symlink()):
            if target.is_symlink() or not target.is_file():
                raise ValueError('session must be a regular Prism context file')
            with target.open('rb') as f:
                if f.seek(0,2)<FOOTER.size:raise ValueError('invalid session')
                f.seek(-FOOTER.size,2)
                total=f.tell()
                magic,offset,length,digest=FOOTER.unpack(f.read())
                if magic!=MAGIC or offset%SECTOR or length==0 or total!=offset+aligned(length):
                    raise ValueError('invalid session footer')
                self.root=ROOT.pack(offset,length,digest)
            subprocess.run(['cp','--reflink=auto','--sparse=always','--',target,path],check=True)
            path.chmod(0o600)
            with path.open('r+b') as volume:volume.truncate(total)
        else:
            path.touch(mode=0o600,exist_ok=False)
        # The advertised address space is sparse. No model-sized file
        # allocation or token reservation takes place during boot.
        available=shutil.disk_usage(path.parent).free
        self.capacity=path.stat().st_size+(available//SECTOR)*SECTOR
        if not self.capacity:raise OSError('no space for a context device')
        with path.open('r+b') as volume:volume.truncate(self.capacity)
    def checkpoint(self,line):
        _,offset,length,digest=line.split()
        offset,length,digest=int(offset),int(length),bytes.fromhex(digest)
        if self.target is None or self.record or length<=0 or len(digest)!=32 or offset<0 or offset%SECTOR or offset+aligned(length)>self.capacity:
            raise ValueError('invalid checkpoint coordinates')
        self.record=(offset,length,digest)
    def publish(self):
        if self.record is None:return
        offset,length,digest=self.record
        with self.path.open('r+b') as f:
            f.seek(offset+aligned(length))
            f.write(FOOTER.pack(MAGIC,offset,length,digest))
            f.truncate()
            f.flush()
            os.fsync(f.fileno())
        os.replace(self.path,self.target)
        fd=os.open(self.target.parent,os.O_DIRECTORY|os.O_RDONLY)
        try:os.fsync(fd)
        finally:os.close(fd)

def aligned(n):return ((n+SECTOR-1)//SECTOR)*SECTOR

@contextlib.contextmanager
def mount(session):
    target=Path(session).absolute() if session is not None else None
    parent=target.parent if target else None
    with tempfile.TemporaryDirectory(dir=parent) as tmp,contextlib.ExitStack() as stack:
        if target:
            lock=os.open(parent,os.O_DIRECTORY|os.O_RDONLY)
            stack.callback(os.close,lock)
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        yield Context(Path(tmp)/'context.raw',target)

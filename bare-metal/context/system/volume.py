"""The guest owns the contents of its context block device.
The launcher stages a sparse copy, then publishes only a clean guest commit.
"""
import contextlib, fcntl, hashlib, json, os, shutil, struct, subprocess, tempfile, zipimport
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

def ownership(record, pins):
    admission=json.loads(record)['admission']
    model=admission['prismModel']
    if (hashlib.sha256(record).hexdigest()!=pins['decoderRecord']
            or admission['modelKappa']!=pins['decoder'] or model['modelKappa']!=pins['decoder']
            or not admission['complete'] or not admission['semanticValid']):
        raise ValueError('unbound session authority')
    grants=model['facets']['desiredState']['sessionOwnership']
    modes={'shared':fcntl.LOCK_SH,'exclusive':fcntl.LOCK_EX}
    if any(set(row)!={'resource','access'} or row['access'] not in modes for row in grants):
        raise ValueError('unknown session grant')
    # The parent grant also excludes older launchers that own the directory.
    # Atomic rename changes the inode, so the write grant must own its name.
    if ([row['resource'] for row in grants]!=['parent','destination']
            or grants[-1]['access']!='exclusive'):
        raise ValueError('incomplete or unordered publication rights')
    return tuple((row['resource'],modes[row['access']]|fcntl.LOCK_NB) for row in grants)


def session_plan():
    from board import resources
    if isinstance(__loader__,zipimport.zipimporter):
        record=__loader__.get_data('decoder.json')
    else:
        record=Path(__file__).with_name('decoder.json').read_bytes()
    return ownership(record,json.loads(resources()[1]))


def coordinate(target):
    # A fixed-size encoding accommodates names up to the filesystem's limit.
    return '.prism-lease-'+hashlib.sha256(os.fsencode(target.name)).hexdigest()


@contextlib.contextmanager
def destination(parent,target,mode):
    name=coordinate(target)
    while True:
        created=False
        try:
            os.mkdir(name,0o700,dir_fd=parent)
            created=True
        except FileExistsError:
            pass
        try:
            fd=os.open(name,os.O_DIRECTORY|os.O_NOFOLLOW|os.O_RDONLY,dir_fd=parent)
        except FileNotFoundError:
            continue
        try:
            fcntl.flock(fd,mode)
            handle=os.fstat(fd)
            if handle.st_uid!=os.geteuid() or handle.st_mode&0o077:
                raise ValueError('unsafe session lease directory')
            # A former owner may have unlinked this directory between open
            # and flock. Never publish under a detached grant.
            def attached():
                try:
                    return os.path.samestat(handle,os.stat(name,dir_fd=parent,follow_symlinks=False))
                except FileNotFoundError:
                    return False
            if not attached():
                continue
            try:
                yield
            finally:
                if created and attached():
                    os.rmdir(name,dir_fd=parent)
            return
        finally:
            os.close(fd)


@contextlib.contextmanager
def mount(session):
    target=Path(session).absolute() if session is not None else None
    parent=target.parent if target else None
    with contextlib.ExitStack() as stack:
        if target:
            directory=os.open(parent,os.O_DIRECTORY|os.O_RDONLY)
            stack.callback(os.close,directory)
            for resource,mode in session_plan():
                if resource=='parent':
                    fcntl.flock(directory,mode)
                else:
                    stack.enter_context(destination(directory,target,mode))
        tmp=stack.enter_context(tempfile.TemporaryDirectory(dir=parent))
        yield Context(Path(tmp)/'context.raw',target)

"""The virtual and materialized image have the same ELF prefix and ordered sectors."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import struct
from bisect import bisect_right
from contextlib import ExitStack
import sys

BASE=Path(__file__).resolve().parent.parent
MAGIC=b'PRISMIMG'
TAG=struct.Struct('<8sI')
def sha(data):return hashlib.sha256(data).hexdigest()
def encode(d):return json.dumps(d,sort_keys=True,separators=(',',':')).encode()
def roundup(n,m):return -(-n//m)*m
def elf_size(header):
    if header[:6]!=b'\x7fELF\x02\x01' or struct.unpack_from('<H',header,18)[0]!=183:
        raise ValueError('AArch64 ELF required')
    off,=struct.unpack_from('<Q',header,40)
    size,count=struct.unpack_from('<HH',header,58)
    return off+size*count

def sources(names):
    # Only the linker reads the original checkpoint. No links or replicas.
    sys.path.insert(0,str(BASE))
    from index import files,manifest
    if names!=[s['sha256'] for s in manifest['shards']]:raise ValueError('unrecognized inputs')
    return files()

def seal(folder):
    folder.mkdir(exist_ok=True)
    plan=BASE/'.local/system'
    g=json.loads((plan/'graph.json').read_bytes())
    elf=(BASE/'target/aarch64-unknown-none/release/prism-image').read_bytes()
    if elf_size(elf)!=len(elf):raise ValueError('unrecognized ELF trailer')
    from board import placement,PROFILE
    from entry import verify
    verify(elf,PROFILE,placement(elf))
    table=encode({field:g[field] for field in ('sources','regions')})
    # Firmware linking consumes the verified image directory only. The
    # original shards are resolved exclusively when exporting their payload.
    leaf=(plan/'image.pages').read_bytes()
    position=elf.index(leaf)
    obj=dict(version=1,leaves=position,root=(plan/'root').read_text(),elf=sha(elf),layout=sha(table),
             length=g['bytes'],page=g['page'],operands=len(g['bindings']))
    obj['shared']=json.loads((plan/'shared.json').read_text())
    desc=encode(obj)
    prefix=elf+TAG.pack(MAGIC,len(desc))+desc
    prefix=prefix.ljust(roundup(len(prefix),g['page']),b'\0')
    (folder/'layout.json').write_bytes(table)
    (folder/'kernel.elf').write_bytes(prefix)
    stamp=sha(prefix)
    (folder/'identity').write_text(stamp+'\n')
    print('boot SHA-256',stamp,'volume bytes',len(prefix)+roundup(g['bytes'],g['page']))

def exact(fd,at,n):
    b=os.pread(fd,n,at)
    if len(b)!=n:raise ValueError('short image read')
    return b

class Image(ExitStack):
    def __init__(self,path,expected=None):
        super().__init__()
        self.path=Path(path)
        self.split=self.path.is_dir()
        def source(p):
            if p.is_symlink():raise ValueError('image segment must be local')
            return self.enter_context(p.open('rb')).fileno()
        try:
            f=source(self.path/'kernel.elf' if self.split else self.path)
            n=elf_size(exact(f,0,64))
            magic,length=TAG.unpack(exact(f,n,TAG.size))
            if magic!=MAGIC:raise ValueError('bad image header')
            info=json.loads(exact(f,n+TAG.size,length))
            if info['version']!=1:raise ValueError('unknown version')
            self.info=info
            self.base=roundup(n+TAG.size+length,info['page'])
            self.prefix=exact(f,0,self.base)
            self.stamp=sha(self.prefix)
            if expected is not None and self.stamp!=expected:raise ValueError('boot root mismatch')
            if sha(self.prefix[:n])!=info['elf']:raise ValueError('damaged ELF')
            self.elf=self.prefix[:n]
            self.size=self.base+roundup(info['length'],info['page'])
            if not self.split:
                if os.fstat(f).st_size!=self.size:raise ValueError('incorrect image size')
                self.fd=f
                return
            if self.stamp!=(self.path/'identity').read_text().strip():raise ValueError('changed boot segment')
            table=(self.path/'layout.json').read_bytes()
            if sha(table)!=info['layout']:raise ValueError('changed image layout')
            graph=json.loads(table)
            if any(len(k)!=64 or bytes.fromhex(k).hex()!=k for k in graph['sources']):
                raise ValueError('bad content identity')
            self.data=[source(p) for p in sources(graph['sources'])]
            sizes=[os.fstat(fd).st_size for fd in self.data]
            self.spans=graph['regions']
            self.keys=[]
            pos=0
            for start,disk,offset,length in self.spans:
                if start!=pos or disk<0 or offset<0 or length<=0 or offset+length>sizes[disk]:
                    raise ValueError('invalid span')
                self.keys.append(pos)
                pos+=length
            if pos!=info['length']:raise ValueError('incomplete coefficient address space')
        except BaseException:
            self.close()
            raise

    def read(self,at,n):
        if not 0<=at<=at+n<=self.size:raise ValueError('invalid range')
        if not self.split:return exact(self.fd,at,n)
        parts=[]
        if at<self.base:
            b=self.prefix[at:at+n]
            parts.append(b)
            at+=len(b)
            n-=len(b)
        at-=self.base
        while n and at<self.info['length']:
            start,disk,offset,length=self.spans[bisect_right(self.keys,at)-1]
            rel=at-start
            amount=min(length-rel,n)
            parts.append(exact(self.data[disk],offset+rel,amount))
            n-=amount
            at+=amount
        if n:parts.append(bytes(n))
        return b''.join(parts)

    def stream(self,destination=None):
        # Refuse partial or corrupt exports. Page identities are embedded in the ELF.
        start=self.info["leaves"]
        length=(self.size-self.base)//self.info['page']*32
        digests=self.elf[start:start+length]
        h=hashlib.sha256()
        h.update(self.prefix)
        if destination:destination.write(self.prefix)
        page=self.info['page']
        if len(digests)!=(self.size-self.base)//page*32:raise ValueError('directory length')
        for i,at in enumerate(range(self.base,self.size,page)):
            span=self.read(at,page)
            if hashlib.sha256(span).digest()!=digests[32*i:32*i+32]:
                raise ValueError(f'bad page {i}')
            h.update(span)
            if destination:destination.write(span)
        return h.hexdigest()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('command',choices=['seal','verify','export'])
    parser.add_argument('source',type=Path)
    parser.add_argument('output',type=Path,nargs='?')
    a=parser.parse_args()
    if a.command=='seal':seal(a.source)
    else:
        with Image(a.source) as image:
            if a.command=='verify':print(image.stream(),image.size)
            else:
                if not a.output:parser.error('export needs an output file')
                with os.fdopen(os.open(a.output,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),'wb') as dst:
                    try:
                        os.posix_fallocate(dst.fileno(),0,image.size)
                        digest=image.stream(dst)
                        dst.flush()
                        os.fsync(dst.fileno())
                    except BaseException:
                        a.output.unlink()
                        raise
                print(digest,image.size,a.output)

def replacement(volume,prefix,expected):
    """Verify the new loader and require identical coefficient geometry and leaves."""
    if sha(prefix)!=expected:raise ValueError('wrong firmware identity')
    n=elf_size(prefix)
    magic,length=TAG.unpack_from(prefix,n)
    if magic!=MAGIC:raise ValueError('bad firmware descriptor')
    info=json.loads(prefix[n+TAG.size:n+TAG.size+length])
    for key in ('version','root','layout','length','page','operands'):
        if info[key]!=volume.info[key]:raise ValueError('incompatible '+key)
    if sha(prefix[:n])!=info['elf']:raise ValueError('incorrect executable')
    count=(volume.size-volume.base)//info['page']*32
    old=volume.info['leaves']
    new=info['leaves']
    if new<0 or new+count>n or volume.elf[old:old+count]!=prefix[new:new+count]:
        raise ValueError('coefficient attestation mismatch')
    return prefix[:n]

def admitted(path):
    """Admit this release's raw disk or its pinned, layout-compatible predecessor."""
    expected=(BASE/'image/identity').read_text().strip()
    original=(BASE/'checks/volume.sha256').read_text().strip()
    volume=Image(path)
    try:
        volume.upgrade=None
        if volume.stamp==original:
            volume.upgrade=((BASE/'image/kernel.elf').read_bytes(),expected)
            replacement(volume,*volume.upgrade)
        elif volume.stamp!=expected:
            raise ValueError('unexpected firmware or volume')
        return volume
    except BaseException:
        volume.close()
        raise

"""Discover virtual CPU affinity IDs from the exact QEMU machine description."""
import os
from pathlib import Path
import struct
import subprocess

def physical_cores():
    # SMT siblings share execution resources. Assign a TCG CPU per available core.
    affinity = os.sched_getaffinity(0)
    return len({(Path('/sys/devices/system/cpu')/f'cpu{i}'/'topology/thread_siblings_list').read_text().strip()
                for i in affinity})

def cpus(data):
    # Flattened device tree token stream, big endian as specified by libfdt.
    magic,total,tree,strings = struct.unpack_from('>4I',data)
    if magic != 0xd00dfeed or total != len(data):
        raise ValueError('invalid machine description')
    path=[]
    properties={}
    pos=tree
    while True:
        token,=struct.unpack_from('>I',data,pos)
        pos+=4
        if token==1:
            end=data.index(0,pos)
            path.append(data[pos:end].decode())
            pos=end+1
        elif token==2:
            path.pop()
        elif token==3:
            size,off=struct.unpack_from('>II',data,pos)
            start=strings+off
            key=data[start:data.index(0,start)].decode()
            pos+=8
            properties.setdefault('/'.join(path),{})[key]=data[pos:pos+size]
            pos+=size
        elif token==9:
            break
        elif token!=4:
            raise ValueError('invalid device tree token')
        pos=(pos+3)&~3
    ids=sorted(int.from_bytes(node['reg'],'big') for path,node in properties.items()
               if path.startswith('/cpus/cpu@') and node.get('device_type')==b'cpu\0')
    if len(ids)>1:
        psci=properties['/psci']
        if psci['method']!=b'hvc\0' or int.from_bytes(psci['cpu_on'],'big')!=0xc4000003:
            raise ValueError('unsupported CPU start contract')
    if not ids or ids[0]!=0 or len(ids)!=len(set(ids)):
        raise ValueError('invalid CPU topology')
    return ids

def machine(cmd,env,tmp,ram):
    width=physical_cores()
    dtb=Path(tmp)/'hardware.dtb'
    model='virt,gic-version=3'
    options=['-accel','tcg,thread=multi','-cpu','max','-smp',str(width),'-m',f'{ram}M',
             '-nodefaults','-no-reboot','-display','none','-monitor','none','-nic','none']
    subprocess.run([*cmd,*options,'-M',model+',dumpdtb='+str(dtb)],env=env,check=True,
                   stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    ids=cpus(dtb.read_bytes())
    if len(ids)!=width:
        raise ValueError('missing execution lanes')
    return [*cmd,*options,'-M',model],struct.pack('<Q',len(ids))+b''.join(struct.pack('<Q',i) for i in ids)

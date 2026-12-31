"""Discover virtual CPU affinity IDs from the exact QEMU machine description."""
import os
from pathlib import Path
from board import PROFILE, RAM, ALIGNMENT, placement
import struct
import subprocess

def physical_cores():
    # SMT siblings share execution resources. Assign a TCG CPU per available core.
    affinity = os.sched_getaffinity(0)
    return len({(Path('/sys/devices/system/cpu')/f'cpu{i}'/'topology/thread_siblings_list').read_text().strip()
                for i in affinity})

def hardware(data, regions=None):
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
    uart = PROFILE['uart']
    caps = PROFILE['processor']['capabilities']
    serial = [struct.unpack('>QQ', node['reg']) for node in properties.values()
              if caps['serial']['device'].encode() in node.get('compatible',b'').split(b'\0')]
    if sum(base == uart['base'] and size >= uart['control']+caps['serial']['wordBits']//8
           for base,size in serial) != 1:
        raise ValueError('unbound UART')
    if regions is not None:
        observed=sorted(struct.unpack('>QQ',node['reg']) for path,node in properties.items()
                        if path.startswith('/memory@') and node.get('device_type')==b'memory\0')
        if observed!=regions:
            raise ValueError(('RAM and projection geometry mismatch',observed,regions))
    ids=sorted(int.from_bytes(node['reg'],'big') for path,node in properties.items()
               if path.startswith('/cpus/cpu@') and node.get('device_type')==b'cpu\0')
    if len(ids)>1:
        psci=properties['/psci']
        power = caps['power']
        width,function,_,_ = power['services']['on']
        identifier = 1<<31 | (width==64)<<30 | power['owner']<<24 | function
        if (psci['method']!=power['conduit'].encode()+b'\0'
                or int.from_bytes(psci['cpu_on'],'big')!=identifier):
            raise ValueError('unsupported CPU start contract')
    if not ids or ids[0]!=0 or len(ids)!=len(set(ids)):
        raise ValueError('invalid CPU topology')
    # QEMU virt uses 64-bit base/length cells and GICv3 SPI triples.
    irq = PROFILE['irq']
    timer = PROFILE['observations']['timer'].encode()
    if sum(timer in n.get('compatible',b'').split(b'\0') for n in properties.values())!=1:
        raise ValueError('missing or ambiguous counter domain')
    controller, = (n for n in properties.values()
                   if irq['compatible'].encode() in n.get('compatible',b'').split(b'\0'))
    (dist, span), *regions = struct.iter_unpack('>QQ', controller['reg'])
    if (int.from_bytes(controller['#interrupt-cells'],'big')!=irq['interruptCells']
            or dist%irq['frame'] or span<irq['route']+irq['special']*irq['banks']['route'][1]//8
            or not regions or any(base%irq['frame'] or size%irq['frame'] or
                size<min(irq['redistributor']['frames'])*irq['frame'] for base,size in regions)):
        raise ValueError('incompatible interrupt controller region')
    if len(regions) != int.from_bytes(controller['#redistributor-regions'],'big'):
        raise ValueError('incomplete GIC redistributor map')
    ports = []
    for device in properties.values():
        if b'virtio,mmio' not in device.get('compatible',b'').split(b'\0'):
            continue
        base, size = struct.unpack('>QQ', device['reg'])
        kind, offset, trigger = struct.unpack('>III', device['interrupts'])
        if (kind != 0 or trigger not in irq['trigger'].values() or base%4 or size<max(PROFILE['transport']['registers'].values())+4
                or irq['privateLines']+offset>=irq['special']):
            raise ValueError('unsupported VirtIO interrupt')
        ports.append((base,irq['privateLines']+offset,trigger))
    if len({a for a,_,_ in ports})!=len(ports) or len({i for _,i,_ in ports})!=len(ports):
        raise ValueError('ambiguous interrupt ownership')
    words = [dist,len(regions),*(x for reg in regions for x in reg),
             *(x for port in sorted(ports,key=lambda p:p[1]) for x in port)]
    return ids, struct.pack('<'+'Q'*len(words),*words)

WORD = struct.Struct('<Q')


def encode(section, values):
    """The length of a vector is measured in its element domain."""
    fields = PROFILE['bank']['fields'][section]
    encoded = []
    for name, kind, *inputs in fields:
        if kind == 'boundary':
            encoded.append(WORD.pack(values[name]))
        elif kind == 'count':
            target, = inputs
            encoded.append(WORD.pack(len(values[target])))
        elif kind == 'bytes':
            encoded.append(values[name])
        elif kind == 'words':
            encoded.extend(WORD.pack(word) for word in values[name])
        else:
            raise ValueError('unknown physical unit')
    return encoded


def resolve_bank(base, limit, stride, config, parts):
    """Evaluate the same admitted address terms over the scattered load."""
    plan = PROFILE['bankProjection']
    bound = (1 << (WORD.size * 8)) - 1
    def checked(value):
        if not 0 <= value <= bound:
            raise ValueError('boot arithmetic outside processor domain')
        return value
    def load(start, stop):
        if stop-start != WORD.size or stop > limit:
            raise ValueError('unauthorized word')
        offset = start-base
        for part in parts:
            if offset < len(part):
                if offset+WORD.size > len(part):
                    break
                return WORD.unpack_from(part,offset)[0]
            offset -= len(part)
        raise ValueError('unbound count')
    values = dict(base=checked(base),limit=checked(limit),config=checked(config),
                  stride=checked(stride),alignment=ALIGNMENT,word=WORD.size,primary=1)
    for term in plan['nodes']:
        key,op = term['id'],term['op']
        a,b = (values[arg] for arg in term['args'])
        if op == 'advance':
            value = checked(a+b)
            if value > limit:
                raise ValueError('insufficient RAM for boot bank')
        elif op == 'multiply':
            value = checked(a*b)
        elif op == 'remove':
            value = checked(a-b)
        elif op == 'align':
            value = checked(-(-a//b)*b)
        elif op == 'load':
            value = load(a,b)
        elif op == 'strict':
            if a >= b:
                raise ValueError('insufficient RAM for boot bank')
            continue
        elif op == 'view':
            if not 0 <= b-a <= bound//2:
                raise ValueError('unrepresentable view')
            value = (a,b)
        else:
            raise ValueError('unresolved boot term')
        if key in values:
            raise ValueError('aliased bank term')
        values[key] = value
    return {name:values[key] for name,key in plan['exports'].items()}


def write_image(path, code, end, config, topology, payload):
    """Resolve the admitted immutable boot bank as a loadable ELF segment."""
    base, stride = placement(code)
    values = dict(end=end,configuration=config,payload=payload)
    segment = PROFILE['memory']['bankSegment']
    parts = []
    for field in segment['fields']:
        if field == 'topology':
            parts.append(topology)
        else:
            parts.extend(encode(field,values))
    ranges = resolve_bank(base,end,stride,len(config),parts)
    size = sum(map(len, parts))
    if ranges['input'] != base + size or ranges['payload'] != (base+size-len(payload),base+size):
        raise ValueError('different boot observations')
    # Extend the loader directory out of line. Existing sections, addresses
    # and offsets remain valid. The linked file is never modified in place.
    record = struct.Struct('<II6Q')
    offset, = struct.unpack_from('<Q', code, 32)
    count, = struct.unpack_from('<H', code, 56)
    table = (len(code) + 7) & ~7
    data = table + (count+1)*record.size
    header = bytearray(code[:64])
    struct.pack_into('<Q', header, 32, table)
    struct.pack_into('<H', header, 56, count+1)
    extra = record.pack({'PT_LOAD':1}[segment['type']], {'read':4}[segment['access']],
                        data, base, base, size, size, 1)
    with path.open('xb') as image:
        image.write(header)
        image.write(memoryview(code)[len(header):])
        image.seek(table)
        image.write(code[offset:offset+count*record.size])
        image.write(extra)
        image.writelines(parts)


def machine(cmd,env,tmp,ram,projection=None):
    width=physical_cores()
    dtb=Path(tmp)/'hardware.dtb'
    model='virt,gic-version=3'
    options=['-accel','tcg,thread=multi','-cpu','max','-smp',str(width),'-m',f'{ram}M',
             '-nodefaults','-no-reboot','-display','none','-monitor','none','-nic','none']
    regions=[(RAM,ram<<20)]
    inherit=()
    if projection is not None:
        # A separate physical region, backed by the sealed descriptor for
        # every boot. Private RAM ends before the first byte of this ROM.
        fd,end=projection
        size=os.fstat(fd).st_size
        private=ram<<20
        if size<=0 or size%1024:
            raise ValueError('projection size is not representable in KiB')
        regions=[(end-private,private),(end,size)]
        inherit=(fd,)
        options[options.index('-m')+1]=str((private+size)//1024)+'K'
        options+=['-object',f'memory-backend-ram,id=work,size={private}',
                  '-object',f'memory-backend-file,id=projections,mem-path=/proc/self/fd/{fd},size={size},readonly=on,rom=on,share=on',
                  '-numa',f'node,nodeid=0,memdev=work,cpus=0-{width-1}',
                  '-numa','node,nodeid=1,memdev=projections']
    subprocess.run([*cmd,*options,'-M',model+',dumpdtb='+str(dtb)],env=env,check=True,pass_fds=inherit,
                   stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    ids,devices=hardware(dtb.read_bytes(),regions)
    if len(ids)!=width:
        raise ValueError('missing execution lanes')
    topology = encode('topology',dict(affinities=ids,devices=devices))
    return [*cmd,*options,'-M',model],b''.join(topology)

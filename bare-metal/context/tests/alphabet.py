"""Reconstruct coefficient words from the pinned SDK, then inspect the linked ELF."""
from collections import Counter
from hashlib import sha256
from pathlib import Path
from copy import deepcopy
import argparse
import json
from math import prod
import re
from instructions import base, decode, output, workers


def need(ok, reason):
    if not ok:
        raise ValueError(reason)


def read(path):
    return json.loads(path.read_bytes())


def dictionary(spec):
    grids = spec['representations']['grids']
    # Count entire magnitude vectors using the SDK's stored selector map.
    # The mask bit pattern at ordinal i is i with an optional even parity bit.
    dimensions = {g['dimension'] for g in grids.values()}
    dimension, = dimensions
    masks = {}
    bits = 8  # One SDK selector is an octet.
    for grid in grids.values():
        role = grid['orientation']
        need(role['action']=='negate' and role['bitOrder']=='leastFirst','unsupported action')
        parity = {'evenParity':True,'identity':False}[role['expansion']]
        masks[parity] = bytes(i | ((i.bit_count() % 2) << (bits-1) if parity else 0)
                             for i in range(1 << (bits-parity)))
    path = 'products/grid.bin'
    grid = (base/'.local'/path).read_bytes()
    need(sha256(grid).hexdigest()==read(base/'checks/generated.json')[path],'foreign alphabet')
    size = len(grid)-len(masks[True])
    need(grid[size:]==masks[True] and size>0 and size%dimension==0,'unbound selector')
    need(all(x < (1 << (bits-1)) for x in grid[:size]),'signed magnitude overflow')
    def expand(entries):
        return bytes(-((entry>>bit)&1) % (1<<bits) for entry in entries for bit in range(bits))
    return dict(MAGNITUDES=(dimension,grid[:size]),NEGATE=(bits,expand(masks[False])),
                PARITY=(bits,expand(masks[True])))


def inspection(path, data, expected):
    sections = output('readelf','-SW',path)
    start,offset,length = (int(x,16) for x in re.search(
        r'\] \.rodata\s+PROGBITS\s+(\w+)\s+(\w+)\s+(\w+)',sections).groups())
    symbols = output('nm','-C','-S',path)
    report = []
    for name,(width,payload) in expected.items():
        (address,size), = re.findall(r'^(\w+) (\w+) [rR] \w+::packed::'+name+'$',symbols,re.M)
        address,size = int(address,16),int(size,16)
        origin = offset+address-start
        need(start<=address<address+size<=start+length and address%width==0,'misplaced '+name)
        need(data[origin:origin+size]==payload,'changed '+name)
        need(data.count(payload)==1,'duplicate '+name)
        report.append(dict(name=name,bytes=width,count=size//width,alignment=width,
                           address=address,offset=origin,sha256=sha256(payload).hexdigest()))
    return report


def references(start,code,tables,orientation):
    """Check static address formation separately from table presence.

    LLVM prints PC-relative displacements. A64 ADRP clears exactly the
    low 12 PC bits independently of the guest translation granule.
    This audit establishes the bases materialized by the compiler, not
    the dynamic values in every register along every branch.
    """
    observed=set()
    for index,line in enumerate(code):
        address=re.fullmatch(r'(adrp?)\s+(x\d+), #(-?\d+)',line)
        if not address:
            continue
        op,reg,displacement=address.groups()
        pc=start+4*index
        if op=='adrp':
            if index+1==len(code):
                continue
            low=re.fullmatch(r'add\s+x\d+, '+reg+r', #(\d+)',code[index+1])
            if not low:
                continue
            pc=(pc>>12<<12)+int(low[1])
        observed.add(pc+int(displacement))
    origins={item['address']:item['name'] for item in tables}
    selected={origins[addr] for addr in observed if addr in origins}
    need(selected=={'MAGNITUDES',orientation},'incorrect linked dictionary bases')


def linked(path,model,host=False):
    program = model['facets']['desiredState']['execution']
    data = path.read_bytes()
    report = dict(firmware=sha256(data).hexdigest(),decoder=model['modelKappa'],
                  tables=inspection(path,data,dictionary(program)))
    if host:
        return report
    need(report['firmware']==(base/'image/identity').read_text().strip(),'foreign image')
    symbols={name:int(addr,16) for addr,name in re.findall(
        r'^(\w+) [tT] (<prism_image::projection::Targets<.+)$',output('nm','-C',path),re.M)}
    entries = []
    with decode() as disassemble:
        for symbol,code in workers(path,data,disassemble):
            if '::Dictionary<' not in symbol:
                continue
            equations = 'blake3:'+re.search(r'::Fold_([0-9a-f]+)',symbol)[1]
            need(equations in program['contractions']['equations'],'unknown coefficient reduction')
            explicit,=re.findall(r'::Dictionary<(false|true)>',symbol)
            mask='NEGATE' if explicit=='true' else 'PARITY'
            start=symbols[symbol]
            references(start,code,report['tables'],mask)
            for label in ('MAGNITUDES',mask):
                shifted=deepcopy(report['tables'])
                item,=(t for t in shifted if t['name']==label)
                item['address']+=item['bytes']
                try:
                    references(start,code,shifted,mask)
                except ValueError:
                    continue
                raise ValueError('accepted displaced dictionary origin')
            ops = Counter(line.split()[0] for line in code)
            need(ops['sdot'] and ops['addv'],'missing signed dot or join')
            entries.append(dict(reduction=equations,instructions=len(code),signedDots=ops['sdot'],
                                stackReferences=sum('[sp' in line for line in code),
                                byteLoads=ops['ldrb'],bitwiseMerges=ops['orr']))
    need(len(entries)==len(program['representations']['grids']),'missing dictionary worker')
    return dict(**report,workers=entries)


def verify(folder,model):
    receipt=read(folder/'alphabet.json')
    program=model['facets']['desiredState']['execution']
    expected=dictionary(program)
    audit=read(folder/'instructions.json')
    provider=read(base/'system/console.json')['admission']['prismModel']
    need(provider['modelKappa']==program['provider'],'different operand provider')
    projection=provider['facets']['desiredState']['execution']['projection']
    grids=program['representations']['grids']
    reductions=Counter(projection['domain']['consumers'][key]['reduction'] for key in grids)
    def check(record):
        need(record['decoder']==model['modelKappa'] and record['firmware']==audit['firmware'],'wrong image')
        for item,(name,(width,payload)) in zip(record['tables'],expected.items(),strict=True):
            need(item['name']==name and item['alignment']==item['bytes']==width and
                 item['count']*width==len(payload) and item['address']%width==0 and
                 item['sha256']==sha256(payload).hexdigest(),'unbound dictionary')
        need(len(record['workers'])==len(program['representations']['grids']),'incomplete workers')
        need(Counter(w['reduction'] for w in record['workers'])==reductions,
             'incorrect dictionary reductions')
        for row in record['workers']:
            match,=[item for item in audit['workers'] if all(item[k]==row[k] for k in
                    ('reduction','instructions','signedDots','stackReferences','byteLoads','bitwiseMerges'))]
            need(min(row['byteLoads'],row['bitwiseMerges'])>=0 and
                 row['byteLoads']+row['bitwiseMerges']<=match['instructions'],'instruction count')
    check(receipt)
    if len(reductions)>1:
        bad=deepcopy(receipt)
        bad['workers'][-1]=next(w for w in receipt['workers']
                                if w['reduction']!=bad['workers'][-1]['reduction'])
        try:
            check(bad)
        except ValueError:
            pass
        else:
            raise ValueError('accepted duplicated worker')
    host = read(folder/'host-alphabet.json')
    need(host['decoder']==model['modelKappa'] and re.fullmatch('[a-f0-9]{64}',host['firmware']),'unbound host')
    for h,b in zip(host['tables'],receipt['tables'],strict=True):
        need(h['address']%h['alignment']==0 and
             all(h[k]==b[k] for k in ('name','count','alignment','bytes','sha256')),'different host dictionary')
    for i in range(len(expected)):
        for key in ('alignment','address','count','sha256'):
            bad=deepcopy(receipt)
            table=bad['tables'][i]
            table[key]='' if key=='sha256' else table[key]+1
            try:
                check(bad)
            except ValueError:
                continue
            raise ValueError('accepted altered '+key)
    # Resolve the measured streams through their admitted representation.
    # One fold can occur on several different operands. Keep the wire
    # coordinate through the join to the actual activation domain.
    carriers=read(folder/'carriers.json')
    wires={str(projection['domain']['wire'][tag]):name
           for tag,name in projection['binding'].items() if name in grids}
    need(set(wires.values())==set(grids),'absent dictionary binding')
    widths={tag:prod(carriers[tag]['plan']['graph']['shape'][1:]) for tag in wires}
    trial=read(folder/'result.json')
    demand=None
    for order in ('stream','stream-reverse'):
        for side,report in trial[order].items():
            counts={tag:(v['rows'],v['blocks']) for tag,v in report['formats'].items() if tag in wires}
            need(counts and (demand is None or counts==demand),'different dictionary demand')
            demand=counts
            products=sum(widths[tag]*blocks for tag,(_,blocks) in counts.items())
            ticks=sum(report['formats'][tag]['ticks'] for tag in counts)
            print(order,side,products,'logical dictionary products',ticks,'inclusive ticks')
    size=sum(len(data) for _,data in expected.values())
    for log in ('candidate.log','stream/candidate.log','pressure.log'):
        counts=re.findall(r'^BASIS .* dictionary_bytes (\d+) ',(folder/log).read_text(),re.M)
        need(counts and all(int(n)==size for n in counts),'physical dictionary charge')
    print('Verified immutable coefficient alphabet',size,'bytes and',len(receipt['workers']),'workers')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host',type=Path)
    options=parser.parse_args()
    model=read(base/'system/decoder.json')['admission']['prismModel']
    print(json.dumps(linked(options.host or base/'image/kernel.elf',model,options.host is not None),indent=2))

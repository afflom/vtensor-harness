"""Reconcile provider prices across receipt replacement and conversation reset."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
from continuity import placements, verify_history

ROOT = Path(__file__).resolve().parents[1]


def require(ok, why):
    if not ok:
        raise ValueError(why)


def record(folder, image):
    app = ROOT/'target/release/prism-chat'
    pin = json.loads((folder/'host-alphabet.json').read_bytes())['firmware']
    require(sha256(app.read_bytes()).hexdigest() == pin, 'different host executable')
    raw = (ROOT/'checks/shared/raw.txt').read_text().strip()
    lines = [raw, raw, '/new', raw, '/quit']
    result = subprocess.run([app, '--image', image, '--ram', (ROOT/'checks/ram.mib').read_text().strip(),
                             '--raw', '--trace', '--tokens', '1'],
                            input=('\n'.join(lines)+'\n').encode(), capture_output=True, check=True)
    with (folder/'economy.log').open('xb') as target:
        target.write(result.stderr)


def derive(folder):
    receipt = json.loads((folder/'continuation.json').read_bytes())
    law = receipt['witness']['algebra']
    guest = (folder/'board.log').read_text()
    host = (folder/'economy.log').read_text()
    decoder = json.loads((folder/'result.json').read_bytes())['decoder']
    expected = re.findall(r'^prediction .+$', guest, re.M)[0]
    require(re.findall(r'^prediction .+$', host, re.M) == [expected]*3, 'different readout after reset')
    require('DONE requests 3 state Cold' in host and host.count('New conversation.') == 1,
            'missing reset or settlement')
    plan, = re.findall(r'^ADMITTED \S+ PLAN (\S+) pages ', host, re.M)
    require(re.findall(r'^image (\S+) coefficients ', guest, re.M) == [plan], 'different operands')
    report = {}
    demands = []
    for name, trace in [('guest',guest),('native',host)]:
        require(re.findall(r'^DECODER (\S+)$', trace, re.M) == [decoder], 'different decoder')
        surface, = re.findall(r'^SURFACE (\S+) workers ', trace, re.M)
        require(receipt['surfaceId'] == 'blake3:'+surface, 'different surface')
        parts = re.split(r'^CONTINUATION reused ', trace, flags=re.M)[1:]
        uses = verify_history(parts, law, trace, native=name=='native')
        counts = []
        for index, part in enumerate(parts):
            # Native reports joined work, the guest discloses per-format
            # totals. Match the fresh, repeated and reset observations.
            peer = demands[(0,1,-1)[index]] if name == 'native' else None
            by_format = placements(part, law['contract']['formats'], matched=peer)
            if name == 'guest':
                demands.append({k:v['direct']+v['indexed'] for k,v in by_format.items()})
            reused, = re.findall(r'^COST_SCOPE .+ reused (\d+)$', part, re.M)
            counts.append(int(reused))
            built, links, uses_of_terms, ticks = map(int, re.findall(
                r'^PARTIAL built_blocks (\d+) shared_blocks (\d+) terms \d+ uses (\d+) bytes \d+ bind_ticks (\d+)$', part, re.M)[0])
            def total(k):
                return sum(x[k] for x in by_format.values())
            require(total('built')==built and total('bindings')==built+links and
                    total('indexed')*law['contract']['domain']['size']==uses_of_terms and
                    total('buildTicks')+total('bindingTicks')==ticks, 'unsettled pricing interval')
        require(counts[:2] == [0,0] and counts[-1]>0, 'no eligible prior evidence after reset')
        report[name] = dict(requests=len(parts), priorPriceDecisions=uses, perRequest=counts,
                            trace=sha256(trace.encode()).hexdigest())
        # Replacing a receipt must not silently replace an existing balance.
        broken = list(parts)
        broken[-1] = re.sub(r'^(COST_PRIOR .+? ticks )\d+', r'\g<1>0', broken[-1], flags=re.M)
        try:
            verify_history(broken, law, trace, native=name=='native')
        except ValueError:
            pass
        else:
            raise ValueError('lost history accepted')
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--record', type=Path)
    args = parser.parse_args()
    if args.record:
        record(args.folder,args.record)
    print(json.dumps(derive(args.folder), sort_keys=True, indent=2))

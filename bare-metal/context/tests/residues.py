"""Recover numerical bounds and work from storage fields and original receipts."""
from pathlib import Path
from copy import deepcopy
import json
import math
import re
import sys

base = Path(__file__).resolve().parents[1]


def load(path):
    return json.loads(path.read_bytes())


def geometry(record):
    sizes = {}
    fields = {}

    def visit(nodes, path):
        for key, n, *rest in nodes:
            if not rest:
                fields[key] = n, path
            else:
                if sizes.setdefault(key, n) != n:
                    raise ValueError('ambiguous field')
                visit(rest[0], path + [key])
    visit(record['fields'], [])
    order = record['order']
    groups = math.prod(sizes[key] for key in order[:-1])
    width = sizes[order[-1]]
    bits = sum(fields[p][0] for p in record['planes'])
    bias = record['bias']
    weight = max(abs(bias), abs((1 << bits) - 1 - bias))

    def maximum(expr):
        if isinstance(expr, int):
            return expr
        op, *args = expr
        if op == 'unsigned':
            return (1 << fields[args[0]][0]) - 1
        if op not in ('add', 'mul'):
            raise ValueError('unknown factor form')
        return (sum if op == 'add' else math.prod)(map(maximum, args))

    if 'factor' in record:
        join, *terms = record['factor']
        if join != 'join' or len(terms) * sizes[record['axis']] != groups:
            raise ValueError('incorrect scale partition')
        gain, segments = max(map(maximum, terms)), 1
    else:
        size, path = fields['factor']
        if path[:-1] != order[:-1]:
            raise ValueError('signed gain traversal mismatch')
        gain, segments = 1 << (size - 1), sizes[path[-1]]
    return groups, width, segments, weight, gain


def derive(record, specialize=False):
    groups, width, segments, weight, gain = geometry(record)
    lanes = groups
    # Project every flat index to its lane and multiplier independently.
    # Each accepted hardware pair consumes equal coordinates half a vector apart.
    multiplier = {}
    for i in range(groups * width):
        k = i * segments // width
        lane = i % lanes
        multiplier.setdefault((k, lane), []).append(i)
    if len(multiplier) != groups * segments * lanes:
        raise ValueError('partial segment')
    taps, = {len(values) for values in multiplier.values()}
    if taps % 2 or any(b - a != lanes for values in multiplier.values()
                       for a, b in zip(values[::2], values[1::2])):
        raise ValueError('invalid pairing')
    pair = 2 * weight * 128
    vectors = taps // 2
    span = max(n for n in range(1, vectors + 1) if n * pair < 1 << 15)
    limit = max(map(len, multiplier.values())) * groups * segments * weight * 128 * gain
    if limit >= 1 << 31:
        raise ValueError('unsafe accumulation')
    plan = dict(groups=groups, segments=segments, lanes=lanes, taps=taps, vectors=vectors,
                span=span, paired=2, subtotal=str(pair * span),
                graph=dict(shape=[None, lanes, groups, segments, taps], maximum=str(limit),
                           incidence=dict(weight=[2,3,4,1], activation=[0,2,3,4,1], gain=[2,3])),
                carrier=dict(operand='i8', subtotal='i16', gain='i16', result='i32',
                             rounding='consumer', join='latest exact', reuse='immutable group'))

    if specialize:
        plan['carrier']['coordinates'] = 'specialize immutable axes'
        plan['views'] = [dict(group=g, activation=min(multiplier[g*segments,0]), gain=g*segments)
                         for g in range(groups)]
    return plan


def verify(folder, path):
    decoder = load(path)['admission']['prismModel']
    x = decoder['facets']['desiredState']['execution']
    p = load(base/'system/console.json')['admission']['prismModel']['facets']['desiredState']['execution']['projection']
    realization = x['residues']['realization']
    specialize = 'coordinates' in realization
    if specialize and realization['coordinates'] != 'specialize immutable axes':
        raise ValueError('unknown coordinate realization')
    expected = {}
    reductions = set()
    for key, name in p['binding'].items():
        reduction = p['domain']['consumers'][name]['reduction']
        state = x['contractions']['equations'][reduction]['state']
        if any(field['domain'] == 'residues' for field in state.values()):
            reductions.add(reduction)
            records = x['representations']
            expected[str(p['domain']['wire'][key])] = derive({**records['affine'], **records['vectors']}[name], specialize)
    plan = load(folder/'planning.json')
    receipt = load(folder/'residues.json')
    if (plan['decoder'] != decoder['modelKappa'] or receipt['decoder'] != plan['decoder']
            or receipt['program'] != plan['artifacts']['residues']['address']):
        raise ValueError('residue program substitution')

    def reconcile(wires):
        if {tag: r['plan'] for tag, r in wires.items()} != expected:
            raise ValueError('residue arithmetic substitution')
        schedules = {}
        for record in wires.values():
            arithmetic = {k: v for k, v in record['plan'].items() if k not in ('graph','subtotal')}
            if schedules.setdefault(record['id'], arithmetic) != arithmetic:
                raise ValueError('incompatible schedules')
        if len(set(json.dumps(v,sort_keys=True) for v in schedules.values())) != len(schedules):
            raise ValueError('duplicate implementation')

    reconcile(receipt['wires'])
    for tag in expected:
        fields = ['span', 'segments', 'subtotal']
        if specialize:
            fields.extend(expected[tag]['views'][0])
        for field in fields:
            altered = deepcopy(receipt['wires'])
            body = altered[tag]['plan']
            if field in body:
                body[field] = 0
            else:
                body['views'][-1][field] += 1
            try:
                reconcile(altered)
            except ValueError:
                continue
            raise ValueError('admitted altered bound or view')
    for prefix in ('control-', ''):
        isa = load(folder/(prefix+'residue-isa.json'))
        linked = load(folder/(prefix+'instructions.json'))
        if any(isa[k] != linked[k] for k in ('firmware','decoder')) or (not prefix and isa['decoder'] != plan['decoder']):
            raise ValueError('unbound residue instructions')
        bodies = [(w['reduction'],w['instructions']) for w in linked['workers'] if w['reduction'] in reductions]
        if [(w['reduction'],w['instructions']) for w in isa['workers']] != bodies:
            raise ValueError('missing widening instructions')
        tags = {str(p['domain']['wire'][k]): p['domain']['consumers'][name]['reduction']
                for k, name in p['binding'].items()}
        if set(expected) != {str(w['tag']) for w in isa['workers']}:
            raise ValueError('incomplete residue inventory')
        for worker in isa['workers']:
            shifts = worker['variableShifts']
            if specialize and not prefix and shifts:
                raise ValueError('variable shift in specialized coefficient worker')
            branches = worker['enclosingBranches']
            if (not 0 <= shifts <= worker['instructions'] or (not shifts and branches)
                    or any(not 0 < n <= worker['instructions'] for n in branches)):
                raise ValueError('impossible disassembly inventory')
            wire = str(worker['tag'])
            first, second = worker['byteProducts'], worker['gainProducts']
            n, step = expected[wire]['vectors'], expected[wire]['span']
            if (tags[wire] != worker['reduction'] or min(first,second) <= 0 or first%2 or second%2
                    or first+second > worker['instructions'] or first*len(range(0,n,step)) != second*n):
                raise ValueError('invalid number of gain products')
    for name in ('control-instructions', 'instructions'):
        workers = [w for w in load(folder/(name+'.json'))['workers'] if w['reduction'] in reductions]
        if {w['reduction'] for w in workers} != reductions:
            raise ValueError('missing projection worker')
        print(name, len(workers), 'residue workers', sum(w['instructions'] for w in workers),
              'instructions', sum(w['stackReferences'] for w in workers), 'stack references')
    demand = None
    for order in ('stream', 'stream-reverse'):
        for side in ('previous', 'candidate'):
            log = (folder/order/(side+'.log')).read_text()
            events = re.findall(r'^FORMAT (\d+) rows (\d+) blocks (\d+) ticks (\d+)$', log, re.M)
            records = [(tag, int(n), int(t)) for tag, _, n, t in events if tag in expected]
            if len(records) != len(expected) or {a for a, _, _ in records} != expected.keys():
                raise ValueError('missing or repeated format')
            trial = {tag: n for tag,n,_ in records}
            if demand is not None and trial != demand:
                raise ValueError('different projection demand')
            demand = trial
            products = sum(math.prod(expected[tag]['graph']['shape'][1:])*n for tag,n,_ in records)
            print(order,side,products,'logical residue products',sum(t for _,_,t in records),'inclusive ticks')


if __name__ == '__main__':
    verify(Path(sys.argv[1]), Path(sys.argv[2]))

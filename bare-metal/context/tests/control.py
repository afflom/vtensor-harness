"""Check direct A64 control transfers against linked ownership.

A call can pass control to its continuation only when the target may
return. Compute that property from the linked graph, without assuming a
particular runtime's panic symbol names. Dynamic targets are explicitly
outside this proof and are conservatively treated as possibly returning.
"""
from bisect import bisect_left, bisect_right
from collections import Counter, defaultdict
from hashlib import sha256
import json
import struct
import re

from instructions import decode

WORD = struct.calcsize('<I')


def require(ok, reason):
    if not ok:
        raise ValueError('A64 control: '+reason)


def intervals(elf, text, functions, literal_bytes, islands=None):
    """AAELF64 function symbols and mapping symbols are separate witnesses."""
    sh, = struct.unpack_from('<Q', elf, 40)
    width, count = struct.unpack_from('<HH', elf, 58)
    section = struct.Struct('<IIQQQQIIQQ')
    require(width == section.size and sh+count*width <= len(elf), 'section extent')
    sections = list(section.iter_unpack(elf[sh:sh+count*width]))
    index, = [i for i, item in enumerate(sections) if item == text]
    require([i for i, item in enumerate(sections) if item[2] & 4] == [index],
            'unexpected executable section')
    def bytes_of(item):
        offset, size = item[4:6]
        require(offset+size <= len(elf), 'truncated table')
        return elf[offset:offset+size]
    table, = [item for item in sections if item[1] == 2]  # SHT_SYMTAB
    record = struct.Struct('<IBBHQQ')
    require(table[9] == record.size and table[6] < len(sections), 'symbol table')
    strings = bytes(bytes_of(sections[table[6]]))
    bodies, marks = set(), set()
    for at, info, _, owner, address, size in record.iter_unpack(bytes_of(table)):
        if owner != index:
            continue
        if info & 15 == 2:  # STT_FUNC (aliases may share an entire span)
            require(size and size % WORD == address % WORD == 0, 'function alignment')
            bodies.add((address, address+size))
            name = strings[at:strings.index(0, at)]
            # LLD's Patch843419Section names the replaced instruction.
            # Match the producer and then verify the entire control pair.
            match = re.fullmatch(rb'__CortexA53843419_([0-9A-Fa-f]+)', name)
            if match and islands is not None:
                require(info == 2 and size == 2*WORD and text[3] <= address < text[3]+text[5],
                        'invalid erratum section')
                word, = struct.unpack_from('<I', elf, text[4]+address-text[3])
                islands.append([address, int(match[1], 16), word])
        if info == 0:  # local STT_NOTYPE
            name = strings[at:strings.index(0, at)].split(b'.')[0]
            if name in (b'$x', b'$d'):
                marks.add((address, name))
    start, size = text[3], text[5]
    stop = start+size
    end = max(v['address']+v['instructions']*WORD for v in functions.values())
    pool = (end+7) & ~7
    resume = pool+literal_bytes
    require(start <= end <= pool < resume < stop, 'literal extent')
    # The physical entry verifier independently determines the exact set
    # of literal addresses. Alignment padding is never an authorized target.
    expected = {(start, b'$x'), (pool, b'$d'), (resume, b'$x')}
    require(expected <= marks, 'missing instruction or data marker')
    for address, name in marks:
        require(start <= address < stop and (name == b'$d') == (pool <= address < resume),
                'conflicting code and data')
    spans = sorted(bodies)
    cursor = start
    for a, b in spans:
        if cursor == end:
            cursor = resume
        require(a == cursor and (b <= end or resume <= a < b <= stop), 'unowned instruction')
        cursor = b
    require(cursor == stop, 'unowned suffix')
    if islands:
        require(all(entry >= resume and site >= resume for entry,site,_ in islands),
                'erratum section in boot')
        islands.sort()
    return spans


# DDI 0487, A64 immediate branch formats. The signed displacement is in
# instruction units relative to the current PC. Decode the register forms
# separately and compare every transfer to LLVM's independent decode.
DIRECT = (
    (0xfc000000, 0x14000000, 0, 26, 'b'),
    (0xfc000000, 0x94000000, 0, 26, 'bl'),
    (0xff000010, 0x54000000, 5, 19, 'b.'),
    (0x7f000000, 0x34000000, 5, 19, 'cbz'),
    (0x7f000000, 0x35000000, 5, 19, 'cbnz'),
    (0x7f000000, 0x36000000, 5, 14, 'tbz'),
    (0x7f000000, 0x37000000, 5, 14, 'tbnz'),
)
REGISTER = {0xd61f0000:'br', 0xd63f0000:'blr', 0xd65f0000:'ret'}
DIRECT_NAMES = {row[-1] for row in DIRECT}


def transfer(pc, word, operation):
    mnemonic = operation.split()[0]
    name = 'b.' if mnemonic.startswith('b.') else mnemonic
    if (word & 0x1c000000) == 0x14000000:
        for mask, fixed, shift, bits, kind in DIRECT:
            if word & mask != fixed:
                continue
            field = (word >> shift) & ((1 << bits)-1)
            sign = 1 << (bits-1)
            delta = ((field ^ sign) - sign) * WORD
            require(kind == name and int(operation.split('#')[-1], 0) == delta,
                    'branch decoder disagreement')
            return name, pc+delta
        if word & 0xfe000000 == 0xd6000000:
            require(REGISTER.get(word & 0xfffffc1f) == name, 'unadmitted register branch')
            return name, None
        if word & 0xffe0001f == 0xd4200000:
            require(name == 'brk', 'trap decoder disagreement')
            return name, None
        # The entry verifier and processor inventory separately establish
        # the authority of the trap and system-effect encodings.
        require(word >> 24 in (0xd4, 0xd5), 'unknown control instruction')
    require(name not in DIRECT_NAMES and name not in REGISTER.values() and name != 'brk',
            'unrecognized transfer')
    return None


def instruction_graph(elf, text, spans):
    # A straight-line run has exactly the return behavior of its terminal
    # transfer. Interior branch targets can enter such a run at any word.
    transfers = {}
    with decode() as disassemble:
        for start, stop in spans:
            offset = text[4]+start-text[3]
            code = bytes(elf[offset:offset+stop-start])
            for i, ((word,), op) in enumerate(zip(struct.iter_unpack('<I', code),
                                                   disassemble(code, start), strict=True)):
                pc = start+i*WORD
                effect = transfer(pc, word, op)
                if effect:
                    transfers[pc] = effect
    return transfers


def consequence(rules, facts):
    """Least closure of finite return paths. A loop alone proves no return."""
    needs = defaultdict(list)
    for parent, children in rules:
        rule = [parent, len(children)]
        for child in children:
            needs[child].append(rule)
    ranks, todo = dict.fromkeys(facts, 0), list(facts)
    while todo:
        for rule in needs[todo.pop()]:
            rule[1] -= 1
            parent, remaining = rule
            if not remaining and parent not in ranks:
                ranks[parent] = len(ranks)
                todo.append(parent)
    return ranks


def verify_closure(rules, facts, ranks):
    # Check both inclusions independently of the work queue. A rank is
    # only evidence of well-founded dependence. No path bound is assumed.
    justified = set(facts)
    require(justified <= ranks.keys(), 'omitted base return')
    for parent, children in rules:
        if all(child in ranks for child in children):
            require(parent in ranks, 'missing return consequence')
            if all(ranks[child] < ranks[parent] for child in children):
                justified.add(parent)
    require(justified == ranks.keys(), 'unfounded return path')


def closed_calls(transfers, barriers):
    """Calls that cannot reach *any* potential escape on ordinary paths.

    A first escape is sufficient to refuse exclusion. In particular, a
    nested RET might bypass its caller. A callee reaching BLR or a trap
    might resume anywhere. No return convention is assumed. At BL follow
    the target, since reaching its continuation would already require
    either an escape or a direct path back from that target.
    """
    facts=set(barriers)
    sites=sorted(facts | transfers.keys())
    def next_site(address):
        i=bisect_left(sites,address)
        require(i<len(sites),'missing control frontier')
        return sites[i]
    rules=[]
    for pc,(op,dest) in transfers.items():
        if op not in DIRECT_NAMES:
            facts.add(pc)
            continue
        rules.append((pc,(next_site(dest),)))
        if op not in ('bl','b'):
            rules.append((pc,(next_site(pc+WORD),)))
    possible=consequence(rules,facts)
    verify_closure(rules,facts,possible)
    return {pc for pc,(op,_) in transfers.items() if op=='bl' and pc not in possible}


def outlined(spans, transfers, launches, islands):
    """An outlined single memory effect has a unique, local continuation.

    LLD AArch64ErrataFix.cpp replaces the load/store at P by B T and
    emits the displaced instruction at T, then B (P + sizeof(instruction)).
    Neither a symbol alone nor a cross-function B is a delegation.
    """
    if not islands:
        return {}
    starts = [a for a,_ in spans]
    ends = dict(spans)
    protected = set(launches) | set(launches.values())
    entries = {item[0] for item in islands}
    require(len(entries) == len(islands) and not entries & protected, 'aliased island')
    returns = {}
    with decode() as disassemble:
        for entry,site,word in islands:
            require(all(type(n) is int and n >= 0 for n in (entry,site,word))
                    and word.bit_length() <= WORD*8, 'invalid island coordinate')
            require(ends.get(entry) == entry+2*WORD and entry not in transfers,
                    'unowned island effect')
            index = bisect_right(starts,site)-1
            require(index >= 0 and starts[index] not in entries | protected and
                    site+WORD < ends[starts[index]], 'unowned island continuation')
            require(transfers.get(site) == ('b',entry) and
                    transfers.get(entry+WORD) == ('b',site+WORD), 'broken island pair')
            # The displaced instruction must be a non-PC-relative memory
            # operation. Never authorize a system instruction or literal load.
            op, = disassemble(struct.pack('<I',word), entry)
            require(op.split()[0] in {'ldr','ldrb','ldrh','ldrsb','ldrsh','ldrsw','str','strb','strh'}
                    and re.search(r'\[(?:x[0-9]+|sp)[,\]]',op) is not None,
                    'unverified displaced instruction')
            returns[entry+WORD] = site+WORD
    incoming = {(pc,dest) for pc,(_,dest) in transfers.items() if dest in entries}
    require(incoming == {(site,entry) for entry,site,_ in islands}, 'foreign island entrance')
    return returns


def settle(spans, transfers, launches, islands=()):
    """Solve direct target ownership and fall-through closure jointly."""
    starts = {a for a, _ in spans}
    outlined_returns = outlined(spans, transfers, launches, islands)
    ordered = sorted(transfers)
    entries = set(launches)
    delegates = set(launches.values())
    require(entries | delegates <= starts and not entries & delegates, 'unresolved launch')
    rules, facts, terminal_calls = [], set(), {}
    sites, edges, linked = Counter(), Counter(), set()
    cursor = 0
    for start, stop in spans:
        while cursor < len(ordered) and (pc := ordered[cursor]) < stop:
            require(start <= pc and pc % WORD == 0, 'site outside owner')
            op, target = transfers[pc]
            sites[op] += 1
            cursor += 1
            require(op in DIRECT_NAMES or op in REGISTER.values() or op == 'brk', 'unknown transition')
            if op in DIRECT_NAMES:
                require(target % WORD == 0, 'target alignment')
                local = start <= target < stop
                if not local or op == 'bl':
                    require(target in starts or outlined_returns.get(pc) == target,
                            'target outside function entries')
                require(target not in entries, 'reentry into boot')
                if target in delegates:
                    require(op == 'b' and launches.get(start) == target, 'bypassed boot')
                    linked.add(start)
                if not local:
                    require(op in ('b', 'bl'), 'condition escapes function')
                edges['local' if local else 'external'] += 1
                # A target inside straight-line instructions reaches the
                # first transfer at or after it. Each body must terminate.
                point = bisect_left(ordered, target)
                require(point < len(ordered), 'unresolved target')
                reached = ordered[point]
                if op != 'bl':
                    rules.append((pc, (reached,)))
            if op in ('ret', 'br'):
                facts.add(pc)
            elif op not in ('b', 'brk'):
                if pc+WORD == stop:
                    require(op == 'bl', 'unowned fallthrough')
                    terminal_calls[pc] = reached
                else:
                    require(cursor < len(ordered) and ordered[cursor] < stop, 'unowned continuation')
                    resume = ordered[cursor]
                    rules.append((pc, (reached, resume) if op == 'bl' else (resume,)))
        require(cursor and ordered[cursor-1]+WORD == stop, 'unterminated body')
    require(cursor == len(ordered), 'transfer outside text')
    require(linked == entries, 'missing boot handoff')
    returns = consequence(rules, facts)
    verify_closure(rules, facts, returns)
    for pc, target in terminal_calls.items():
        require(target not in returns, 'return beyond caller at '+hex(pc))
    report = dict(functions=len(spans), words=sum((b-a)//WORD for a,b in spans),
                direct=dict(sorted(edges.items())), sites=dict(sorted(sites.items())),
                terminalCalls=len(terminal_calls),
                possibleReturns=sum(ordered[bisect_left(ordered,a)] in returns for a,_ in spans))
    if islands:
        report['outlined'] = islands
    return report


def graph(elf, text, functions, checked, profile):
    islands = []
    spans = intervals(elf, text, checked['functions'], checked['literalBytes'], islands)
    transfers = instruction_graph(elf, text, spans)
    launches = {functions[v['symbol']][0]:functions[v['target']][0]
                for v in profile['processor']['entries'].values()}
    return spans, transfers, settle(spans, transfers, launches, islands)


def audit(elf, text, functions, checked, profile):
    return graph(elf, text, functions, checked, profile)[2]


def evidence(elf, text, functions, checked, profile):
    # Preserve only function extents and transfer words. Their position
    # inside an owner is a word index and each owner starts at the prior
    # end except at the verified literal pool.
    spans, ops, summary = graph(elf, text, functions, checked, profile)
    rows = []
    for start, stop in spans:
        effects = [[(pc-start)//WORD, struct.unpack_from('<I', elf, text[4]+pc-text[3])[0]]
                   for pc in range(start, stop, WORD) if pc in ops]
        rows.append([(stop-start)//WORD, effects])
    return dict(image=sha256(elf).hexdigest(), summary=summary, bodies=rows)


def encode(record):
    # One function per line keeps branch changes local in source control.
    head = json.dumps(dict(image=record['image'], summary=record['summary']), indent=2)
    rows = (json.dumps(row, separators=(',', ':')) for row in record['bodies'])
    return head.removesuffix('\n}')+',\n  "bodies": [\n    '+',\n    '.join(rows)+'\n  ]\n}'


def recover(record, processor, profile):
    # This proves closure of the archived relation. Only regeneration
    # against the complete ELF proves that its inventory is exhaustive.
    require(set(record) == {'image', 'summary', 'bodies'} and
            record['image'] == processor['firmware'], 'firmware binding')
    physical = processor['processor']
    functions = physical['functions']
    origin = processor['origin']
    end = origin + WORD*sum(v['instructions'] for v in functions.values())
    resume = ((end+7) & ~7)+physical['literalBytes']
    stop = resume+processor['outside']['bytes']
    expected = {v['address']:v for v in functions.values()}
    entries = {functions[v['symbol']]['address'] for v in profile['processor']['entries'].values()}
    spans, transfers, launches = [], {}, {}
    pc = origin
    with decode() as disassemble:
        for length, effects in record['bodies']:
            if pc == end:
                pc = resume
            require(type(length) is int and length > 0 and pc+length*WORD <= stop, 'invalid span')
            if pc < end:
                require(pc in expected and length == expected[pc]['instructions'], 'changed entry span')
            spans.append((pc, pc+length*WORD))
            prior = -1
            for index, word in effects:
                require(type(index) is int and prior < index < length and type(word) is int
                        and 0 <= word < 1 << (WORD*8), 'invalid site')
                prior = index
                pos = pc+index*WORD
                instruction, = disassemble(struct.pack('<I', word), pos)
                effect = transfer(pos, word, instruction)
                require(effect is not None, 'non-transfer site')
                transfers[pos] = effect
                if pc < end:
                    require(instruction.split()[0] == expected[pc]['operations'][index],
                            'changed entry operation')
            if pc < end:
                for i, op in enumerate(expected[pc]['operations']):
                    if op in DIRECT_NAMES or op.startswith('b.') or op in REGISTER.values() or op == 'brk':
                        require(pc+i*WORD in transfers, 'missing entry site')
            if pc in entries:
                site = pc+(length-1)*WORD
                require(site in transfers and transfers[site][0] == 'b'
                        and transfers[site][1] >= resume, 'invalid launch edge')
                launches[pc] = transfers[site][1]
            pc += length*WORD
    require(pc == stop and set(launches) == entries, 'incomplete text coverage')
    islands = record['summary'].get('outlined', [])
    require(all(entry >= resume and site >= resume for entry,site,_ in islands),
            'island outside program')
    measured = settle(spans, transfers, launches, islands)
    require(measured == record['summary'], 'changed control summary')
    return spans, transfers, launches, measured


def replay(record, processor, profile):
    return recover(record, processor, profile)[-1]

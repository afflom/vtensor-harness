"""Necessary instruction visits between consecutive local indirect calls.

This checks the linked control projection, with each call assumed to resume
at its own continuation. It does not assume successful stores, effective
addresses, control over exceptions, or authority over a callee's return.
"""
import json
import struct
from control import WORD, require
from families import audit_control
from instructions import decode


def cuts(start, words, transfers, candidates, *, entry=False):
    """Delete each candidate and test reachability from the chosen origins."""
    end = start + words * WORD
    sites = set()
    edges = {}
    for pc in range(start, end, WORD):
        op, target = transfers.get(pc, (None, None))
        if op == 'blr':
            sites.add(pc)
        require(op != 'br', 'unresolved local jump')
        successors = set()
        if op not in ('ret', 'brk', 'b'):
            successors.add(pc + WORD)
        if target is not None and op != 'bl':
            successors.add(target)
        edges[pc] = {p for p in successors if start <= p < end}
    require(sites, 'absent resolution site')

    def reaches(exclude):
        pending = [start] if entry else [p + WORD for p in sites]
        visited = set()
        while pending:
            pc = pending.pop()
            if pc in sites:
                return True
            if pc != exclude and pc not in visited and pc in edges:
                visited.add(pc)
                pending.extend(edges[pc])
        return False

    require(reaches(None), 'no resolution path from claimed origin')
    return sorted(p for p in candidates if not reaches(p))


def acquisition(start, words, transfers, releases):
    # A mandatory visit after the call alone can mask an authority
    # bypass on initial entry. Require a common separator on both paths
    # and a separate instruction required only on the repeat path.
    repeat = cuts(start, words, transfers, releases)
    first = cuts(start, words, transfers, releases, entry=True)
    require(set(first).intersection(repeat), 'missing common entry barrier')
    require(set(repeat).difference(first), 'missing separate release barrier')
    return first, repeat


def separation(directory):
    read = lambda name: json.loads((directory/(name+'.json')).read_bytes())
    programs = read('completion')['programs']
    report = {}
    with decode() as disassemble:
        for name, binary in sorted(programs.items()):
            graph, receipt = ((read('control'), read('processor')) if name == 'provider'
                              else binary['evidence'])
            _, transfers, _ = audit_control(binary, graph, receipt)
            worker, = [r for r in binary['regions'] if 'prism_worker' in r['names']]
            first = worker['start']
            releases = {}
            for index, word in worker['accesses']:
                pc = first + index * WORD
                operation, = disassemble(struct.pack('<I', word), pc)
                # A release-store attempt in this A64 realization. The
                # result of an exclusive store remains a separate effect.
                if operation.split()[0] == 'stlxr':
                    releases[pc] = operation
            entry, required = acquisition(first, worker['words'], transfers, releases)
            report[name] = dict(image=binary['image'], code=worker['code'],
                                entry=entry, required=[[p, releases[p]] for p in required])
    return report

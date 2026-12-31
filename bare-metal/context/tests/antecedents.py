"""Derive rule prerequisites from the residual relation. Never grant proof credit."""
from collections import Counter, defaultdict, deque
from pathlib import Path
import json
import sys

from completion import digest, insert, load, require


def frontier(keys, blocked):
    """Conjunction over exact occurrences before grouping by kind.

    Propagate only through complete premise sets. A blocked component
    without a base case stays unresolved, as do consumers that need it.
    """
    uses = defaultdict(set)
    left = {}
    causes = defaultdict(set)
    for target, premises in blocked.items():
        require(target in keys and premises and premises <= keys, 'foreign or vacuous premise')
        left[target] = len(premises)
        for key in premises:
            uses[key].add(target)
    ready = deque(keys - blocked.keys())
    for key in ready:
        causes[key].add(key[0])
    while ready:
        key = ready.popleft()
        for target in uses[key]:
            causes[target].update(causes[key])
            left[target] -= 1
            if not left[target]:
                ready.append(target)
    cycles = {k for k,n in left.items() if n}
    return Counter((k[0],tuple(sorted(causes[k]))) for k in blocked if k not in cycles), cycles


def render(agenda, summary):
    require(agenda['scope'] == summary['scope'], 'wrong admission scope')
    # Archive coordinates are scalars or tuples of scalars. Restore the
    # tuple, preserving the distinction between a name and a product.
    def key(kind, coordinate):
        return kind,tuple(coordinate) if isinstance(coordinate,list) else coordinate

    residual = {}
    for kind, rows in agenda['laws'].items():
        for occurrence, claim in rows:
            insert(residual,key(kind,occurrence),claim)
    require(digest(sorted(residual.items())) == summary['missing'] == agenda['missing'],
            'changed residual relation')
    blocked = {}
    for output, inputs in agenda['blocked']:
        insert(blocked,key(*output),{key(*p) for p in inputs})
    counts, cycles = frontier(set(residual),blocked)
    roots = Counter(k[0] for k in residual if k not in blocked)
    require(sum(roots.values()) + sum(counts.values()) + len(cycles) == len(residual),
            'incomplete decomposition')
    lines = ['# Outstanding proof dependencies','',
             f"Of {len(residual):,} open claims, {sum(roots.values()):,} have no further derivation "
             f"recorded and {len(blocked):,} have a conditional rule. "
             f"{len(cycles):,} depend on an unresolved cycle.",'',
             'Each row groups conclusions by their complete set of outstanding prerequisite kinds. '
             'The verifier requires evidence at every referenced coordinate. These counts do not establish '
             'correctness or estimate latency.','',
             '| Conditional conclusion | Required together | Claims |','|---|---|---:|']
    for (kind,terms),n in sorted(counts.items(),key=lambda pair:(-pair[1],pair[0])):
        lines.append(f"| {kind} | {' + '.join(terms)} | {n:,} |")
    lines += ['','## Shared prerequisites','',
              'These figures count dependent conclusions only. The intersection identifies '
              'relationships that must be resolved together in this graph. It grants no proof credit.','',
              '| Prerequisite | Dependent claims | Requiring this alone | Always required alongside |',
              '|---|---:|---:|---|']
    for term in sorted({x for _,terms in counts for x in terms}):
        groups=[(set(terms),n) for (_,terms),n in counts.items() if term in terms]
        overlap=set.intersection(*(g for g,_ in groups))-{term}
        total=sum(n for _,n in groups)
        exclusive=sum(n for g,n in groups if len(g)==1)
        lines.append(f"| {term} | {total:,} | {exclusive:,} | {' + '.join(sorted(overlap)) or '—'} |")
    lines += ['','## No further derivation recorded','',
              '| Required proof | Claims |','|---|---:|']
    for kind,n in sorted(roots.items(),key=lambda pair:(-pair[1],pair[0])):
        lines.append(f'| {kind} | {n:,} |')
    lines += ['','See the [full inventory](obligations.md) for the linked scope and reproduction commands.']
    return '\n'.join(lines)+'\n'


if __name__ == '__main__':
    sys.stdout.write(render(load(Path(sys.argv[1])),load(Path(sys.argv[2]))['summary']))

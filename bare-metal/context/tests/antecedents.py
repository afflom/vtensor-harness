"""Derive rule prerequisites from the residual relation. Never grant proof credit."""
from collections import Counter, defaultdict, deque
from pathlib import Path
import json
import sys

from completion import digest, insert, load, require


def supports(keys, blocked):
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
        causes[key].add(key)
    while ready:
        key = ready.popleft()
        for target in uses[key]:
            causes[target].update(causes[key])
            left[target] -= 1
            if not left[target]:
                ready.append(target)
    cycles = {k for k,n in left.items() if n}
    return {k:frozenset(causes[k]) for k in blocked if k not in cycles},cycles


def frontier(keys,blocked):
    exact,cycles=supports(keys,blocked)
    return Counter((k[0],tuple(sorted({p[0] for p in ps}))) for k,ps in exact.items()),cycles


def impact(keys,blocked):
    """Least leaf set per output family under the disclosed conjunctions.
    Cross-check every consequence by firing the original rules to quiescence.
    This is a counterfactual analysis, isolated from the proof inventory.
    """
    exact,_=supports(keys,blocked)
    targets=defaultdict(set)
    for key,ps in exact.items():
        targets[key[0]].update(ps)
    for kind,leaves in sorted(targets.items()):
        require(leaves<=keys-blocked.keys(),'non-leaf input')
        predicted={k for k,ps in exact.items() if ps<=leaves}
        live=set(leaves)
        while True:
            delta={k for k,ps in blocked.items() if ps<=live}-live
            if not delta:break
            live.update(delta)
        require(live-leaves==predicted,'inexact support projection')
        yield kind,Counter(k[0] for k in leaves),Counter(k[0] for k in predicted)


def audit_placements(programs,residual,index):
    """Check the shortest distances by local equations, independently of BFS.

    Every finite positive distance must decrease on some edge. A cycle
    cannot invent a premise. Every edge to a known row must contribute.
    """
    from control import WORD
    sites=defaultdict(set)
    for kind,key in residual:
        if isinstance(key,tuple) and len(key)==2 and key[0] in programs and type(key[1]) is int:
            sites[key].add(kind)
    rows={}
    for owner,row in index:
        require(all(type(n) is int and n>=0 for n in row.values()),'invalid dependency distance')
        insert(rows,tuple(owner),row)
    regions={(p,r['start']):r for p,image in programs.items() for r in image['regions']}
    require(rows.keys()==regions.keys(),'incomplete placement index')
    counts=defaultdict(Counter)
    for (p,pc),r in regions.items():
        expected={kind:0 for i in range(r['words']) for kind in sites.get((p,pc+i*WORD),())}
        for _,_,target,_ in r['continuity']['outgoing']:
            for kind,n in rows.get((p,target),{}).items():
                expected[kind]=min(n+1,expected.get(kind,n+1))
        require(expected==rows[p,pc],'unwitnessed or missing placement dependency')
        for kind,n in expected.items():
            counts[kind]['local' if n==0 else 'inherited']+=1
            if not r['placement']['unresolved']:
                counts[kind]['affine']+=1
    return counts


def render(agenda, inventory):
    summary=inventory['summary']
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
    if 'trace' in inventory['programs']['provider']:
        lines+=['','## Exact prerequisite sets by target','',
                'For each conditional family, take the union of its reachable leaf coordinates. '
                'Replay only those hypothetical premises through the whole graph and check the '
                'result against the compiled supports. Totals include the target, exclude the leaves '
                'and overlap between rows. No premise is granted.','',
                '| Target | Distinct leaves | Required together | Target claims | All consequences |',
                '|---|---:|---|---:|---:|']
        for kind,leaves,outputs in impact(set(residual),blocked):
            text=', '.join(f'{n:,} {k}' for k,n in sorted(leaves.items()))
            lines.append(f'| {kind} | {leaves.total():,} | {text} | {outputs[kind]:,} | {outputs.total():,} |')
    reach=audit_placements(inventory['programs'],residual,agenda['placements'])
    lines += ['','## Placement after proof resolution','',
              'Each row counts linked regions that contain an open proof coordinate of this kind '
              'or reach one through disclosed invocation edges. Each region counts once per kind. '
              'The last column is the subset with no unresolved affine placement flag. '
              'A balanced return can still require evidence about its saved link or a callee. '
              'The agenda retains shortest edge distances and the original proof coordinates. '
              'Image-wide authority, other non-text obligations and undisclosed edges remain separate.','',
              '| Open proof in linked text | Local | Inherited only | Of both, clear affine flag |',
              '|---|---:|---:|---:|']
    for kind,row in sorted(reach.items()):
        lines.append(f"| {kind} | {row['local']:,} | {row['inherited']:,} | {row['affine']:,} |")
    lines += ['','## No further derivation recorded','',
              '| Required proof | Claims |','|---|---:|']
    for kind,n in sorted(roots.items(),key=lambda pair:(-pair[1],pair[0])):
        lines.append(f'| {kind} | {n:,} |')
    lines += ['','See the [full inventory](obligations.md) for the linked scope and reproduction commands.']
    return '\n'.join(lines)+'\n'


if __name__ == '__main__':
    sys.stdout.write(render(load(Path(sys.argv[1])),load(Path(sys.argv[2]))))

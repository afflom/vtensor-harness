"""Project the obligation difference without allocating one row per parameter."""
from collections import Counter
from pathlib import Path
import json
import sys

from demand import placement


def trace_coverage(programs,names):
    lines=['','## Ordered machine traces','',
           'Each trace compares successful steps with arbitrary ordered memory replies. '
           'An interval needs every step. A local frame additionally preserves all '
           'protected registers and returns without borrowing external resources. '
           'These counts overlap the register and finite intervals.','',
           '| Image | Step instances | Outside | Complete intervals | Local frames | Finite calls |',
           '|---|---:|---:|---:|---:|---:|']
    origins=Counter()
    sole=Counter()
    uses=Counter()
    schemas=set()
    for name,b in sorted(programs.items(),key=lambda pair:names[pair[0]]):
        t=b['trace']
        schemas.update(k for k,_,_ in t['schemas'])
        residual=t['residual']
        frames=sum(frame is not None for *_,frame in t['applications'])
        lines.append(f"| {names[name]} | {t['instructions']:,} | {residual['words']:,} | "
                     f"{t['complete']:,} | {frames:,} | {len(t['paths']):,} |")
        origins.update(source[0] for p in t['paths'] for source in p['sources'])
        for key,op,n in residual['families']:
            uses[key,op]+=n
        for _,terms in residual['regions']:
            if len(terms)==1:
                (slot,_),=terms
                key,op,_=residual['families'][slot]
                sole[key,op]+=1
    lines+=['',f"{len(schemas):,} distinct equations. Finite input sources comprise "
            +', '.join(f'{n:,} {k}' for k,n in sorted(origins.items()))+'. '
            'The guard distinguishes acceptance and refusal on ordinary return. '
            'Input authority, persistent backing and the effects on both paths remain separate.',
            '', '### Missing single-family prerequisites','',
            f"Of {len(uses):,} unresolved shapes, {len(sole):,} occur as the only remaining "
            f"shape in {sole.total():,} intervals. Counts rank opportunities to attempt composition. "
            "Every substitution still requires its own checked operands. All conjunctions are "
            "retained under each image’s trace in [completion.json](completion.json).",'',
            '| Shape | Operation | Occurrences | Intervals waiting on this shape alone |',
            '|---|---|---:|---:|']
    for key,op in sorted(sole,key=lambda x:(-sole[x],x)):
        lines.append(f'| `{key}` | {op} | {uses[key,op]:,} | {sole[key,op]:,} |')
    return lines


def changes(before,after):
    """Compare families only. Never carry evidence across admitted scopes."""
    fields=('required','established','open')
    def row(counts,key):
        if key not in counts:
            return (0,)*len(fields)
        values=tuple(counts[key][f] for f in fields)
        if (any(type(n) is not int or n<0 for n in values) or
                values[0]!=values[1]+values[2]):
            raise ValueError('inconsistent obligation counts')
        return values
    for key in sorted(before.keys()|after.keys()):
        old,new=row(before,key),row(after,key)
        if old!=new:
            yield key,tuple(b-a for a,b in zip(old,new))


def comparison(folder,summary):
    from series import checks
    control=json.loads((folder/'result.json').read_bytes())['previous']['firmware']
    source,=(path.parent for path in checks.glob('*/result.json')
             if json.loads(path.read_bytes())['candidate']['firmware']==control)
    prior=json.loads((source/'completion.json').read_bytes())['summary']
    lines=['','## Change against the paired control','',
           f"Control firmware `{control}` has scope `{prior['scope']}`. "
           "The table shows net changes in family counts. A zero change does not "
           "establish identity or authorize reuse across scopes.",'',
           '| Family | Required change | Established change | Open change |',
           '|---|---:|---:|---:|']
    for key,(total,proved,remaining) in changes(prior['counts'],summary['counts']):
        lines.append(f"| {key} | {total:+,} | {proved:+,} | {remaining:+,} |")
    lines+=['',f"Residual identity changed from `{prior['missing']}` to `{summary['missing']}`."
            if prior['missing']!=summary['missing'] else
            f"Both residuals have identity `{summary['missing']}`."]
    return lines


def render(directory):
    report=json.loads((directory/'completion.json').read_bytes())
    s=report['summary']
    names={entry['program']:entry['workload']+' / '+entry['observation']+' ('+entry['model'].split(':')[-1][:12]+')'
           for entry in json.loads((directory/'programs.json').read_bytes())['results']}
    names['provider']='Full provider'
    lines=['# Whole-runtime verification','',
           '**'+('Closed' if s['complete'] else 'Open')+'** for scope `'+s['scope']+'`.',
           '',f"The compiler inspected {s['models']} admissions, {s['terms']:,} distinct facet terms and "
           f"{s['words']:,} A64 words across {s['images']} linked images. "
           'Counts overlap. A controller transition, a physical effect and an ownership proof answer different questions.',
           '', '| Obligation | Required | Established | Open |','|---|---:|---:|---:|']
    for key,c in s['counts'].items():
        lines.append(f"| {key} | {c['required']:,} | {c['established']:,} | {c['open']:,} |")
    if 'resolution' in s:
        lines+=comparison(directory,s)
    package=s['package']
    directory=s['directory']
    lines+=['','## Linked representations','',
            f"The launcher resolves {len(package['members'])} physical operands under `{package['key']}`. "
            'The importer, dependencies, byte extents and pinned contents are checked separately from Python effects.',
            '',f"The {directory['bytes']:,}-byte read-only directory projects {len(directory['runs'])} sealed extents. "
            f"The linked text contains {len(directory['references'])} direct references. "
            'The rank proof covers each possible byte address. It does not by itself authorize a dynamic DMA transfer.',
            '','## Applied rules','',
            '| Judgment | Distinct inputs | Uses | Discharged | Without a rule |',
            '|---|---:|---:|---:|---:|']
    for kind,rows in sorted(s['schemas'].items()):
        uses=sum(r[1] for r in rows)
        pending=s['counts'][kind]['required']-uses
        if not 0<=pending<=s['counts'][kind]['open']:raise ValueError('unaccounted rule uses')
        lines.append(f"| {kind} | {len(rows):,} | {uses:,} | {sum(r[2] for r in rows):,} | {pending:,} |")
    if 'finite image' in s['schemas']:
        lines+=['','## Finite transformations','',
            'The same transition relation was evaluated on each linked image using the pinned '
            'SLEIGH lift and scalar calling convention. For each valid state and event the '
            'verifier requires exactly one read from the corresponding immutable coordinate. '
            'Every out-of-domain input must refuse without a read. These are properties of the '
            'loaded function. The instruction rule also reconciles the control, ordered arithmetic '
            'and memory effects with the entire linked frame. The application claims retain '
            'call-site coverage, mutation on success, '
            'preservation on refusal and execution authority as separate requirements.','',
            '| Workload | Entry | Code bytes | Table bytes |',
            '|---|---:|---:|---:|']
        for key,p in sorted(report['programs'].items(),key=lambda item:names[item[0]]):
            leaf=p['finite']
            lines.append(f"| {names[key]} | {leaf['entry']:#x} | {len(bytes.fromhex(leaf['code']))} | "
                         f"{len(bytes.fromhex(leaf['data']))} |")
    if 'resolution' in s:
        graph=s['resolution']
        lines+=['','## Register transformations','',
                f"Prism scheduled {graph['required']:,} judgments from {graph['known']:,} direct facts. "
                f"The typed graph shares {graph['conjunctions']:,} conjunction uses across "
                f"{graph['gates']:,} gates. The independent replay reconstructed the ranked applications "
                "and the open difference before publishing any derived judgment.",'',
                "For each admitted register interval the constructor checks the exact linked words, "
                "ordered dictionary bindings, register updates and outgoing state. Lean checks "
                "the full composition over arbitrary initial register contents. This establishes "
                "the local instruction relation. Entry, downstream behavior and resource settlement "
                "retain separate obligations.",'',
                '| Workload | Register intervals | Instructions |',
                '|---|---:|---:|']
        for key,p in sorted(report['programs'].items(),key=lambda item:names[item[0]]):
            starts=set(p['updates'])
            size=sum(r['words'] for r in p['regions'] if r['start'] in starts)
            lines.append(f"| {names[key]} | {len(starts)} | {size} |")
    if 'trace' in report['programs']['provider']:
        lines+=trace_coverage(report['programs'],names)
    accesses=sum(len(r['accesses']) for b in report['programs'].values() for r in b['regions'])
    lines+=['', 'Control and exception sites, exception or system effect, external frame effect and relative '
            'return are implications under the owning program’s entry and exception authority. A proof '
            'of an implication gives no execution grant. An application outside that context also requires '
            'the original authority. The corresponding roots remain open above.',
            '', '“Control and exception sites” is a static instruction-site judgment. It checks the '
            'direct-transfer span and the local register transfers and explicit exception or system '
            'encodings (A64 groups `0xd4` and `0xd5`). It excludes instruction-fetch and data faults, '
            'memory authority, exclusion of literal pools, callee behavior and transitive control flow. '
            'Those properties require separate evidence.',
            '', 'Access demand is conditional on instruction refinement, ordinary entry, indirect transfers, '
            'system effects and verified return targets. Entry authority requires evidence for excluded '
            'continuations and proof that every normal resumption restores '
            'the stack pointer at its call site. A finite envelope cannot discharge this condition. '
            'Opaque external effects retain memory authority obligations.',
            '', 'The [Sail projection](../../../DERIVATION.md#projecting-ordinary-retirement) proves local '
            'fallthrough after post-decode checks. Ordered events and monitor writes remain in settlement. '
            'The enclosing provider owes entry, exception and inter-core visibility evidence. '
            'The integer rule bounds signed sums for all admitted '
            'prefixes. It does not certify rounding or identify an executing instruction.',
            '',f'The memory authority families cover {accesses:,} load/store group sites. Each member records '
            'its word index and encoding. Effective addresses, aliasing and device authority remain open.',
            '','## Linked inventory','',
            '| Workload and observation | Functions | Words | Indirect calls and jumps | Returns |',
            '|---|---:|---:|---:|---:|']
    effects=Counter()
    bodies=Counter()
    for address,program in sorted(report['programs'].items(),key=lambda p:names[p[0]]):
        regions=program['regions']
        words=sum(r['words'] for r in regions)
        branches=sum(len(r['registerTransfers']) for r in regions)
        returns=sum(len(r['returns']) for r in regions)
        lines.append(f'| {names[address]} | {len(regions):,} | {words:,} | {branches:,} | {returns:,} |')
        effects.update(op.split()[0] for r in regions for _,_,op in r['system'])
        bodies.update(r['code'] for r in regions)
    lines+=['',f"These images contain {sum(bodies.values()):,} function intervals with {len(bodies):,} "
            'distinct byte sequences. Equal bytes can depend on different addresses and callers. '
            'A proof of their common transfer law must still bind each use to its actual environment.',
            '', '### Exception and system sites','',
            '| LLVM operation | Occurrences |','|---|---:|']
    for key,n in effects.most_common():
        lines.append(f'| `{key}` | {n:,} |')
    lines+=['','## Physical execution','',
            'The linked region binds the initialized extent, contributing object section, '
            'relocations, ordered operations and operand substitutions. Counts are static. '
            'A pair transfer can generate multiple accesses. An external operation can '
            'require authority beyond the explicit reads and writes shown here.','',
            '| Workload and observation | Shapes | Micro-ops | Loads | Stores | External ops | Code relocations | Data relocations |',
            '|---|---:|---:|---:|---:|---:|---:|---:|']
    for key,program in sorted(report['programs'].items(),key=lambda p:names[p[0]]):
        ops=Counter()
        for reg in program['regions']:
            ops.update(reg['effects']['uses'])
        proof=program['realization']
        fixups=sum(row[4] for row in proof['sections'])
        lines.append(f"| {names[key]} | {program['transformations']['terms']:,} | {ops['steps']:,} | "
                     f"{ops['LOAD']:,} | {ops['STORE']:,} | {ops['external']:,} | {fixups:,} | {len(proof['data']):,} |")
    lines+=['', '## Normal-entry continuation evidence','',
            '| Workload and observation | Calls | No normal resumption | Returns | Link and stack identities, subject to premises |',
            '|---|---:|---:|---:|---:|']
    totals=Counter()
    for address,program in sorted(report['programs'].items(),key=lambda p:names[p[0]]):
        row=Counter()
        for region in program['regions']:
            proof=region['continuity']
            row.update({k:len(proof[k]) for k in ('calls','excluded','returns')})
            row['pair']+=sum(link and stack for _,link,stack,_ in proof['returns'])
        totals.update(row)
        lines.append(f"| {names[address]} | {row['calls']:,} | {row['excluded']:,} | {row['returns']:,} | {row['pair']:,} |")
    local=s['counts']['relative return']['established']
    lines+=['',f"The call rule covers {totals['calls']:,} instructions in "
            f"{s['counts']['call continuation']['required']:,} regions. "
            f"Of {totals['returns']:,} returns, {local:,} satisfy the local rule, "
            f"{totals['pair']-local:,} require additional premises and "
            f"{totals['returns']-totals['pair']:,} lack at least one required identity. "
            "A local identity applies only to normal paths from the region entry. "
            "Admissible entrants, exception behavior, memory authority and arithmetic are separate judgments.",
            '','## Physical effect coordinates','',
            'Each explicit memory access belongs to one instruction and one ordered transfer. '
            'The address projection forgets memory-derived addresses. Relative offsets apply to '
            'ordinary entry with preserved stack at nested resumptions. Neither a relative address '
            'nor a mapping grants permission to read or write.','',
            '| Workload | Relative reads | Other reads | Relative writes | Other writes | Live slots at calls |',
            '|---|---:|---:|---:|---:|---:|']
    slots=Counter()
    for key,p in sorted(report['programs'].items(),key=lambda row:names[row[0]]):
        counts=Counter((op,offset is not None) for r in p['regions']
                       for i,m,op,size,offset in r['continuity']['footprint'])
        uses=s['protection'][key]
        demand=sum(1 for r in p['regions'] for row in r['continuity']['conditions']
                   if row[1]=='callee' and len(row)==5)
        if demand!=sum(uses.values()):
            raise ValueError('unclassified protected span')
        slots.update(uses)
        lines.append(f"| {names[key]} | {counts['LOAD',True]:,} | {counts['LOAD',False]:,} | "
                     f"{counts['STORE',True]:,} | {counts['STORE',False]:,} | {demand:,} |")
    lines+=['','## Affine access and placement','',
            'The table counts explicit load and store micro-operations. Each interval is relative '
            'to one incoming register and one access mode. The compiler keeps the original order, '
            'widths and dynamic operands. Intervals measure support, independently of traffic.',
            '', '| Workload | Stack | Other incoming registers | Unresolved operands | Coalesced spans | Complete local coordinates |',
            '|---|---:|---:|---:|---:|---:|']
    totals=Counter()
    for key,p in sorted(report['programs'].items(),key=lambda row:names[row[0]]):
        sp=p['machine']['ports'][0]
        layout=p['realization']
        local=Counter()
        for r in p['regions']:
            demand=r['demand']
            c=r['continuity']
            local['stack']+=sum(at is not None and op in ('LOAD','STORE') for _,_,op,_,at in c['footprint'])
            local['other']+=len(c['addresses'])
            local['late']+=len(demand['operands'])
            local['spans']+=len(demand['spans'])
            local['full']+=bool(demand['spans'] and not demand['operands'])
            plan=r['placement']
            end=next(limits for port,limits in plan['closure'] if port==sp)
            local['unresolved']+=plan['unresolved']
            local['pending']+=len(plan['pending'])
            local['edges']+=len(c['outgoing'])
            if end is None:
                local['cycle']+=1
            else:
                pair=tuple(map(int,end))
                local['expanded']+=end!=plan['local']
                local['finite']+=1
                fit=placement(pair,layout['limit']-layout['stack'],layout['limit'],1<<(8*sp[2]))
                local['fit']+=fit is not None
        totals.update(local)
        lines.append('| '+names[key]+' | '+' | '.join(f'{local[k]:,}' for k in
                     ['stack','other','late','spans','full'])+' |')
    lines+=['',f"The graph retains {totals['edges']:,} outgoing edges and {totals['pending']:,} unresolved "
             "direct destination or operand bindings. "
             f"{totals['unresolved']:,} regions reach a missing binding, unresolved control or external effect, dynamic operand or unresolved cycle. "
             "Over the disclosed affine edges, "
             f"{totals['expanded']:,} stack envelopes expand beyond local demand. "
             f"{totals['finite']:,} have finite endpoints and {totals['cycle']:,} reach nonzero displacement cycles. "
             f"Of the finite envelopes, {totals['fit']:,} admit at least one geometric origin in their image’s "
             "primary reserve. This is an isolated containment test. It grants no permission, proves no "
             "particular invocation fits and excludes dynamic demand, alignment, aliasing and interference. "
             "The complete per-owner memory and settlement obligations remain necessary."]
    lines+=['','| Effect on the demanded caller span | Occurrences |','|---|---:|']
    lines.extend(f'| {name} | {n:,} |' for name,n in sorted(slots.items()))
    lines+=['','These are static comparisons of explicit stores. Disjoint writes and empty write sets '
            'still require the corresponding return and authority premises. Live write exclusion '
            'covers the exact unknown store or nested call while the protected bytes remain live. '
            'A recursive, indirect or otherwise unresolved effect cannot discharge a preservation claim.',
            '','## Inspect the difference','',
            'From `bare-metal/context` use `python3 -B tests/completion.py --missing /tmp/open.json --agenda /tmp/agenda.json`. '
            'Image coordinates in that output use the program key and virtual address in '
            '[completion.json](completion.json). The [strict gate](../../../DERIVATION.md#whole-runtime-completion) '
            'requires fresh linked evidence and no open claims.',
            '', 'The [timing comparison](admission.md) is independent of coverage.']
    return '\n'.join(lines)+'\n'


if __name__=='__main__':
    sys.stdout.write(render(Path(sys.argv[1])))

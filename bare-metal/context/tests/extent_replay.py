"""Recover exclusive owners from the in-band complement, without the guest AVL algorithm."""
from array import array
from collections import Counter, namedtuple
import json
import lzma
from pathlib import Path
import re
import struct
import sys

from grant_receipt import one, quote, split, refusal, thresholds, activation, MIB


def check(condition, why):
    if not condition:
        raise ValueError('physical partition: '+why)


def stream(contract, data):
    word = contract['word']
    values = array('Q', data)
    check(values.itemsize==word, 'wrong word')
    if sys.byteorder != 'little':
        values.byteswap()
    sites = {int(k):v for k,v in contract['sites'].items()}
    fields = namedtuple('State',contract['fields'])
    length = len(fields._fields)
    stride = len(contract['record'])*word
    i = 0
    while i < len(values):
        pc = values[i]
        i += 1
        if not pc:
            check(i==len(values), 'trailing event')
            return
        action = sites[pc]
        state = fields(*values[i:i+length])
        i += length
        check(state.base<=state.frontier<=state.published<=state.end<=state.limit,'nested lease')
        free = set()
        root = not state.head
        last = state.base-1
        while values[i]:
            begin,end = values[i:i+2]
            i += 2
            check(last<begin<end<state.frontier and begin%stride==end%stride==0,
                  'invalid or nonmaximal hole')
            root |= begin==state.head
            free.update((begin,end))
            last = end
        i += 1
        check(root and bool(free)==bool(state.head),'unbound complement')
        if action=='lease' and 'directory' in contract:
            address,width=values[i:i+2]
            i+=2
            check(address==contract['space']+fields._fields.index('end')*word and width==word,
                  'wrong lease destination')
            check(values[i]==pc+struct.calcsize('<I') and sites[values[i]]=='/lease',
                  'missing completed store')
        free.add(state.frontier)
        yield action,state,free
    raise ValueError('missing completion')


def joined(events):
    pending = False
    for action,s,after in events:
        if pending:
            yield '/alloc',s,after
        pending = action=='inline'
        yield action,s,after
    check(not pending,'open inline effect')


def replay(contract,data,trace):
    start,end = map(int,one(r'BOOT .* heap (\d+) limit (\d+)',trace))
    word = contract['word']
    stride = len(contract['record'])*word
    base = start+(-start%stride)
    previous = None
    holes = {base}
    owners = {}
    # Bind the reported extents to actual allocator transitions, including
    # page capacity *before* allocating the relation itself. Only the
    # activation owner still live at admission can witness a coordinate.
    columns = {}
    if 'COORDINATES ' in trace or 'COORDINATE_OWNERS ' in trace:
        domain, bound, forward, inverse = map(int, one(
            r'COORDINATES domain (\d+) codomain (\d+) forward_bytes (\d+) inverse_bytes (\d+)', trace))
        addresses = list(map(int, one(r'COORDINATE_OWNERS forward (\d+) inverse (\d+)', trace)))
        check(0 <= bound <= domain, 'foreign coordinate range')
        for address, count, limit, amount in zip(addresses, [domain, bound], [bound, domain], [forward, inverse]):
            width = 0 if not limit else 1 << ((limit.bit_length() + 7) // 8 - 1).bit_length()
            check(width <= word and amount == count * width, 'unjustified coordinate width')
            check(bool(address) == bool(amount) and address not in columns, 'missing or aliased column')
            if amount:
                columns[address] = dict(bytes=amount, count=count, width=width)
    coordinates = {}
    stack = []
    peak = [0,0,0]
    live = occupied = requests = returns = 0
    visits = 0
    marks = {}
    maxima = {}
    pins = []
    tight = None
    acquisitions = Counter()
    stages = Counter()
    leases = Counter()
    snapshots = [json.loads(x) for x in re.findall(r'^PARTITION \S+ (\[.*\])$',trace,re.M)]
    check(len(snapshots)==2,'missing guest counters')
    pages = [tuple(map(int,m)) for m in re.findall(
        r'^OWNERSHIP heap_pages_returned (\d+) capacity_before (\d+) capacity_after (\d+)$',trace,re.M)]
    check(len(pages)==len(snapshots),'missing publication boundary')
    changes = []
    physical = []
    phase = 'activation'
    def snapshot():
        return dict(payload=live,rounding=occupied-live,holes=s.frontier-base-occupied,
                    suffix=end-s.frontier,pinned=end-s.end,unpublished=s.published-s.frontier,
                    owners=len(owners),requests=requests,retirements=returns)
    inline = 0
    for action,s,after in joined(stream(contract,data)):
        check((s.base,s.limit)==(base,end),'foreign provider')
        check(s.failures==0 and s.inspections>=visits,'refused or lost search')
        visits = s.inspections
        if previous:
            check(previous.page in (0,s.page),'changed page domain')
            if action not in ('/alloc','/dealloc') and s.published!=previous.published:
                check(s.published==s.frontier and not pins and previous.page==s.page and
                      s.page and previous.published>s.published,'unexplained settlement')
                def capacity(address):
                    return max(0,s.end//s.page - (address+s.page-1)//s.page)
                before,now = capacity(previous.published),capacity(s.published)
                if before!=now:
                    changes.append((now-before,before,now))
            if action not in ('/alloc','/dealloc'):
                check(holes==after, 'unobserved complement change')
                check(s.frontier==previous.frontier and s.head==previous.head,'unobserved mutation')
        if not previous:
            check(s.end==end and s.frontier==base and after==holes,'unobserved initial effect')
        if action=='/lease':
            check(previous.end!=s.end and s.page and s.end%s.page==0,'invalid lease boundary')
            if previous.end>s.end:
                pins.append(previous.end)
                leases[phase] += 1
            else:
                check(pins and pins.pop()==s.end,'unmatched return of suffix')
        elif previous:
            check(s.end==previous.end,'unobserved lease effect')
        if action=='inline':
            inline += 1
            action = 'alloc'
        if action.startswith('/'):
            check(stack and stack.pop()==action[1:],'unpaired effect')
        else:
            stack.append(action)
        if action in ('admit','/admit','observe','/observe'):
            phase = {'admit':'admission','/admit':'evaluation','observe':'observation','/observe':'settlement'}[action]
            check(phase not in marks,'ambiguous trial observation')
            if action == 'admit':
                check(columns.keys()==coordinates.keys(), 'missing coordinate owner')
            marks[phase] = snapshot()
        if action in ('/alloc','/dealloc'):
            # Symmetric difference of the change points of two indicator
            # functions identifies a single flipped half-open interval.
            change = holes ^ after
            check(len(change)==2,'nonlocal ownership change')
            a,b = sorted(change)
            width = b-a
            check(a%stride==b%stride==0 and a>=base and b<=s.end,'unaligned or pinned')
            check(previous.end==s.end and previous.page==s.page,'lease changed during allocation')
            if action=='/alloc':
                size = s.live-live
                check(a not in owners and sum(x<=a for x in holes)%2==1 and
                      not any(a<x<b for x in holes),'overlap')
                owners[a] = size
                live += size
                occupied += width
                requests += 1
                stages[phase] += 1
                if a in columns and size == columns[a]['bytes']:
                    check(phase == 'activation' and previous.page, 'late coordinate allocation')
                    free = max(0,previous.end//previous.page -
                               (previous.published+previous.page-1)//previous.page)
                    coordinates[a] = dict(**columns[a], address=a, occupied=width,
                                          allocation=requests, available=free)

            else:
                check(a in owners and sum(x<=a for x in holes)%2==0 and
                      not any(a<x<b for x in holes),'retiring foreign interval')
                if a in coordinates and 'retirement' not in coordinates[a]:
                    if phase == 'activation':
                        del coordinates[a]
                    else:
                        # The directory belongs to the active provider.
                        # Both request and reset must settle before shutdown.
                        check(not snapshots and not pins, 'retired live coordinate owner')
                        coordinates[a]['retirement'] = returns+1
                size = owners.pop(a)
                live -= size
                occupied -= width
                returns += 1
            check(0<size<=width and size+stride>width,'wrong physical width')
            expected = max(previous.published,s.frontier) if s.page else s.frontier
            check(s.published==expected,'inconsistent publication')
            holes = after
        check((s.live,s.occupied,s.requests)==(live,occupied,requests),'unaccounted demand')
        peak = list(map(max,peak,[live,occupied,s.frontier-base]))
        check(peak==[s.peakLive,s.peakOccupied,s.peakExtent],'unexplained high water')
        if action=='/alloc':
            acquisitions[phase] += width
        remaining = s.end-s.published
        if tight is None or tight['free']>remaining:
            tight = dict(phase=phase, free=remaining, **snapshot())
        if phase not in maxima or maxima[phase]['suffix']>end-s.frontier:
            maxima[phase] = snapshot()
        while snapshots and snapshots[0]==[live,occupied,*peak,requests,visits,0]:
            snapshots.pop(0)
            check(s.end==end and s.page and not pins,'settlement during a lease')
            physical.append(max(0,end//s.page - (s.frontier+s.page-1)//s.page))
        previous = s
    check(not stack and not pins and not snapshots,'unsettled effect or unmatched counters')
    workspaces = releases(trace,pages,physical,changes,s.page,leases)
    check((len(owners),sum(owners.values()))==(requests-returns,live),'dangling owners')
    if columns:
        check(coordinates.keys()==columns.keys(), 'unbound relation')
        check(min(domain,coordinates[addresses[0]]['available'])==bound, 'incorrect initial grant')
        check(all('retirement' in c for c in coordinates.values()), 'coordinate retained after shutdown')
    return dict(**({'coordinates':[coordinates[a] for a in addresses]} if columns else {}),
                inline=inline,alignment=base-start,requests=requests,retirements=returns,
                **({'workspaceReleases':workspaces} if workspaces else {}),
                final=snapshot(),leases=dict(leases),tight=tight,acquired=dict(acquisitions),phases=dict(stages),marks=marks,peaks=maxima)


def releases(trace,pages,physical,changes,page_size,leases):
    # Heap publication and directory revocation have independent causes.
    # Map every heap delta to the observed old/new publication boundary.
    # A lower directory ceiling additionally requires ordered evidence of
    # a transient lease and its surviving inventory at that settlement.
    check(changes==[(n,after-n,after) for n,before,after in pages if n],
          'unreconciled page return')
    workspaces = []
    for (returned,before,after),available,frame in zip(
            pages,physical,trace.split('SETTLED ')[:-1],strict=True):
        released = after-before-returned
        check(available==after and released>=0, 'unreconciled page return')
        if released:
            temporary,retained = map(int,one(
                r'EXTENTS reads \d+ verified \d+ direct_bytes \d+ transient_bytes (\d+) resident_pages (\d+)',frame))
            check(temporary>=released*page_size and retained==before and
                  one(r'WORKSPACE transient_pages (\d+)',frame)=='0' and leases,
                  'unreconciled directory release')
            workspaces.append(dict(visible=before,temporary=released,returned=returned,available=after))
    return workspaces


def assess(folder, contract, case, trace, data):
    reference = (folder/'pressure.log').read_text()
    check(one(r'firmware (.*)', trace)==contract['elf'], 'different linked firmware')
    observed = replay(contract,data,trace)
    n,physical,fixed,growth,transfer,scores = quote(trace)
    at = observed['marks']['admission']
    check(at['suffix']-at['unpublished']-at['pinned']==physical, 'unbound grant interval')
    check(at==observed['marks']['evaluation'], 'allocation during quotient')
    if case=='declined':
        final = thresholds(folder,reference)[1]
        extra = final-1-activation(folder,reference)
        declined = refusal(folder,trace,extra)
        check(not observed['leases'] and set(observed['marks'])=={'admission','evaluation'},
              'causal effect during refusal')
        check(declined['bytes']==(final-1)*MIB,'wrong adjacent refusal')
    else:
        accepted = split(folder,reference,trace)
        high = min(observed['peaks'].values(), key=lambda v:v['suffix'])
        check(high['suffix']+observed['alignment']==accepted['beforeAlignment'],'alignment mismatch')
        check(observed['leases'] and 'settlement' in observed['marks'],'missing physical effect')
        # A residual is an algebraic difference, not a classification of
        # any individual allocation or a prediction of the next trial.
        residual = {k:high[k]-at[k] for k in ('payload','rounding','holes')}
        residual['payload'] -= fixed+growth+scores
        residual['priorBoundary'] = -at['unpublished']-at['pinned']
        residual['transferQuote'] = -transfer
        check(sum(residual.values())==accepted['readoutSlack']-high['suffix'],'unexplained gap')
        observed['pressure'] = dict(positions=n,quoted=accepted['readoutSlack'],
                                    observed=high['suffix'],difference=residual)
    return observed


def evidence(folder, linked=False):
    record = json.loads((folder/'custody.json').read_text())
    contract = record['contract']
    if (folder/'directory.json').exists():
        directory=json.loads((folder/'directory.json').read_bytes())
        check(contract['directory']==directory,'unsealed directory profile')
        from control import WORD
        check(contract['loads']==[pc+WORD for pc,_ in directory['references']],'wrong consuming sites')
        check(set(record['lookups'])=={'declined','split'},'incomplete directory traces')
        for case, rows in record['lookups'].items():
            previous=None
            for pc,slot,count in rows:
                check(all(type(v) is int for v in (pc,slot,count)) and pc in contract['loads']
                      and 0<=slot<directory['bytes']//directory['width'] and count>0,
                      'unbound lookup')
                check(previous is None or (pc,slot)>previous,'duplicated lookup')
                previous=(pc,slot)
        check(record['lookups']['split'],'directory never consumed')
    if linked:
        from extent_trace import linked as extract, base
        check(contract==json.loads(json.dumps(extract(base/'image/kernel.elf'))),'changed sites')
    for case in ('declined','split'):
        trace = (folder/('custody-'+case+'.log')).read_text()
        raw = lzma.decompress((folder/('custody-'+case+'.xz')).read_bytes())
        check(assess(folder,contract,case,trace,raw)==record[case], 'different '+case+' accounting')
    return record


if __name__=='__main__':
    r = evidence(Path(sys.argv[1]), '--linked' in sys.argv)
    print('Verified allocator effects',r['split']['requests'],r['split']['retirements'],
          'with',sum(r['split']['leases'].values()),'leases')

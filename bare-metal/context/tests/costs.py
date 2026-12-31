"""Reconcile independent numerical, logical and physical request counters.

One receipt per fresh measured request. Prefix restoration, compiler work,
launcher preparation and activation have independent lifetimes. Never add
logical accesses, verified fills and resident capacity into one byte total.
"""
import json
from pathlib import Path
import re
import sys


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def counters(trace,key):
    row, = re.findall('^'+key+r' (.+)$', trace, re.M)
    parts = row.split()
    values = dict(zip(parts[::2], map(int, parts[1::2]), strict=True))
    require(2*len(values)==len(parts) and all(n>=0 for n in values.values()),
            'ambiguous or negative '+key)
    return values


def price(trace, guest):
    """Reconcile one active measurement without mixing bytes and ticks."""
    measured = counters(trace,'PRICING')
    require(set(measured)=={'singles','single_ticks','runs','pages','run_ticks'},
            'unrecognized pricing evidence')
    single, groups = measured['singles'], measured['runs']
    pages = measured['pages']
    single_ticks, group_ticks = measured['single_ticks'], measured['run_ticks']
    require(pages >= groups+groups and bool(pages)==bool(groups),'multi-page geometry')
    require((single or not single_ticks) and (groups or not group_ticks),'phantom duration')
    schedule = counters(trace,'SCHEDULE')
    extent = counters(trace,'EXTENTS')
    require(single+groups==schedule['submissions'],'unpriced submission')
    require(single+pages==extent['verified'],'unpriced page')
    require(single+groups<=extent['reads']==counters(trace,'DELIVERY')['extents'],
            'unaccounted delivery')
    elapsed = single_ticks+group_ticks
    observed = dict(singleIssues=single,groupIssues=groups,groupPages=pages,
                    singleTicks=single_ticks,groupTicks=group_ticks,
                    acquisitionTicks=elapsed)
    if guest:
        timing = counters(trace,'TIME')
        frequency, = re.findall(r'^ADMITTED \w+ ticks_per_second (\d+)$',trace,re.M)
        require(int(frequency)>0 and elapsed==timing['io']+timing['verify']<=timing['ticks'],
                'acquisition clock mismatch')
        observed.update(clock='guest',ticksPerSecond=int(frequency),ioTicks=timing['io'],
                        exposedVerificationTicks=timing['verify'])
    else:
        # The Linux provider reads Instant::elapsed().as_nanos(). The trace
        # records the combined cost and cannot identify the two components.
        observed.update(clock='monotonicNanoseconds')
    return observed


def account(trace, page):
    def fields(key):
        return counters(trace,key)

    extent, source = fields('EXTENTS'), fields('SOURCE')
    table, work = fields('TABLE'), fields('CONTRACTIONS')
    sharing, integrity = fields('SHARING'), fields('INTEGRITY')
    predictions = list(map(int,re.findall(r'^prediction \d+ token \d+ scores (\d+) ',trace,re.M)))
    require(predictions and sum(predictions)==fields('REDUCTION')['scores'],'readout demand')
    require(sharing['prepared']+sharing['avoided']==sharing['evaluated'],'coefficient work')
    require(work['streamed_bytes']==sharing['borrowed_bytes']+sharing['stitched_bytes'],
            'projection views')
    require(table['source_bytes']==table['borrowed_bytes']+table['stitched_bytes'],'table views')
    logical = source['mapped_bytes']+source['raw_bytes']
    require(logical==work['streamed_bytes']+table['source_bytes'],'source attribution')
    require(work['unshared_bytes']>=work['streamed_bytes'],'negative shared traversal')
    require(extent['verified']==integrity['checked_pages']==work['fills'],'page verification')
    installed, temporary = extent['direct_bytes'], extent['transient_bytes']
    require(page>0 and installed%page==0 and temporary%page==0 and
            installed+temporary==page*extent['verified'],'physical page conservation')
    return dict(predictions=len(predictions),scores=sum(predictions),
                evaluated=sharing['evaluated'],prepared=sharing['prepared'],
                avoidedPreparations=sharing['avoided'],
                avoidedTraversalBytes=work['unshared_bytes']-work['streamed_bytes'],
                logicalBytes=logical,mappedViewBytes=source['mapped_bytes'],
                rawViewBytes=source['raw_bytes'],readCalls=extent['reads'],
                installedBytes=installed,transientBytes=temporary,
                verifiedFillBytes=installed+temporary)


def compare(folder):
    footprint=json.loads((folder/'footprint.json').read_bytes())
    result=json.loads((folder/'result.json').read_bytes())
    require(footprint['firmware']==result['candidate']['firmware'],'foreign page geometry')
    page=footprint['pageBytes']
    trials={}
    guests=['','reverse/','stream/']
    if 'stream-reverse' in result:
        guests.append('stream-reverse/')
    for anchor, names in ([(key,('previous','candidate')) for key in guests] +
                          [('',('host','control')),('cpu-reverse/',('host','control'))]):
        for name in names:
            label=anchor+name
            trace=(folder/(label+'.log')).read_text()
            observed=account(trace,page)
            guest = name in ('previous','candidate')
            observed['pricing']=price(trace,guest)
            for label_change in ['singles','pages','submissions']+(['single_ticks','run_ticks'] if guest else []):
                key = 'SCHEDULE' if label_change=='submissions' else 'PRICING'
                pattern = '^'+key+r' .*?\b'+label_change+r' (\d+)'
                changed,n=re.subn(pattern,lambda m:m[0][:-len(m[1])]+str(int(m[1])+1),
                                  trace,count=1,flags=re.M)
                require(n==1,'missing price counter '+label_change)
                try:
                    price(changed,guest)
                except ValueError:
                    continue
                raise ValueError('unaccounted pricing change '+label_change)
            if guest:
                case=result[anchor.rstrip('/')] if anchor else result
                receipt=case[name]
                if 'installedBytes' in receipt:
                    for key in ('installedBytes','transientBytes'):
                        require(receipt[key]==observed[key],'changed destination byte count')
                    require(receipt['readBytes']==observed['verifiedFillBytes'],'missing physical bytes')
                else:
                    require(receipt['readBytes']==observed['installedBytes'],'changed legacy receipt')
            trials[label]=observed
    # Corrupt a conservation identity in each distinct dimension.
    for field in ['prepared','stitched_bytes','raw_bytes','verified','direct_bytes','transient_bytes']:
        changed,n=re.subn(r'\b'+field+r' (\d+)',lambda m:field+' '+str(int(m[1])+1),trace,count=1)
        require(n==1,'missing counter '+field)
        try:
            account(changed,page)
        except ValueError:
            continue
        raise ValueError('unaccounted '+field)
    return dict(decoder=result['decoder'],pageBytes=page,requests=trials)


if __name__=='__main__':
    print(json.dumps(compare(Path(sys.argv[1])),indent=2))

"""Reconcile externally visible execution against the store's charge laws."""
from pathlib import Path
import re
import sys


def require(value, message):
    if not value:
        raise ValueError(message)


def reconcile(trace):
    def numbers(expression):
        values, = re.findall('^' + expression, part, re.M)
        return tuple(map(int, values))

    observed=set()
    before=(0,0,0)
    replays=[]
    segments=trace.split('\nCONTINUATION reused ')
    require(len(segments)>1,'no request observations')
    for part in segments[1:]:
        prefix,added=numbers(r'(\d+) added (\d+)$')
        hits,composed,retained,total,avoided=numbers(
            r'PRODUCTS reused (\d+) mixtures (\d+) retained (\d+) charge_bytes (\d+) skipped_matrix_bytes (\d+)$')
        inputs,shared,outputs=numbers(r'RETAINED inputs (\d+) input_charge (\d+) result_charge (\d+)$')
        projections,partitions=numbers(r'GROUPS projections (\d+) partitions (\d+) ')
        reads,verified=numbers(r'EXTENTS reads (\d+) verified (\d+) ')
        rows,ticks=numbers(r'REDUCTION scores (\d+) ticks (\d+)$')
        predictions=re.findall(r'^prediction \d+ token \d+ scores (\d+) blake3:([0-9a-f]+) bytes (.+)$',part,re.M)
        require(predictions and all(int(n)>0 for n,_,_ in predictions),'missing score extent')
        require(total==shared+outputs and bool(inputs)==bool(shared)==bool(outputs),'inconsistent store inventory')
        require(inputs<=before[0]+retained,'owner without admission')
        if not retained:
            require(shared<=before[1] and outputs<=before[2],'unattributed charge')
        if avoided:
            require(hits+composed,'unattributed skipped extent')
        # Infer replays from the causal trace, independently of the
        # request ordinal. A reset can repeat a value with fresh work.
        if prefix and not added and len(predictions)==1 and not projections:
            require(predictions[0] in observed,'new observation without evaluation')
            require(hits==len(predictions) and avoided and not composed,'missing readout reuse')
            require(not any((reads,verified,rows,ticks,partitions,retained)),'unexpected replay work')
            replays.append(avoided)
        if not hits and not composed:
            require(sum(int(n) for n,_,_ in predictions)==rows,'unaccounted score reduction')
        observed.update(predictions)
        before=inputs,shared,outputs
    return len(segments)-1,replays


def mutations(trace):
    # Derive the repeated observation from the trace. Neither a session
    # ordinal nor equality of the selected token grants physical reuse.
    separator='\nCONTINUATION reused '
    parts=trace.split(separator)
    for i,part in enumerate(parts[1:],1):
        if not re.match(r'[1-9]\d* added 0$',part,re.M) or 'GROUPS projections 0 ' not in part:
            continue
        for field in ['charge_bytes','input_charge','result_charge','skipped_matrix_bytes',
                      'PRODUCTS reused','mixtures','retained','REDUCTION scores','EXTENTS reads']:
            pattern=rf'({field} )(\d+)'
            def toggle(m):
                value=int(m[2])
                return m[1]+str(0 if value else 1)
            changed,n=re.subn(pattern,toggle,part)
            require(n==1,'ambiguous request field '+field)
            try:
                reconcile(separator.join([*parts[:i],changed,*parts[i+1:]]))
            except ValueError:
                continue
            raise ValueError('undetected ledger change '+field)
        return
    raise ValueError('no readout replay in pressure trial')


def check(directory):
    pressures=[directory/'pressure.log',*sorted((directory/'lease').glob('*.log'))]
    paths=[directory/'board.log',*pressures]
    for name in ('stream','stream-reverse'):
        paths.extend(directory/name/file for file in ('candidate.log','previous.log'))
    for root in (directory,directory/'cpu-reverse'):
        paths.extend(root/file for file in ('host.log','control.log'))
    count=0
    skipped=[]
    for path in paths:
        try:
            n,replays=reconcile(path.read_text())
            if path in pressures:
                require(replays,'missing pressure replay')
        except ValueError as error:
            raise ValueError(('ledger evidence',path,str(error))) from error
        count+=n
        skipped.extend(replays)
    mutations(pressures[0].read_text())
    print('Bound',count,'request ledgers,',len(skipped),'resolved readouts and',sum(skipped),
          'logical matrix bytes skipped on those readouts')


if __name__=='__main__':
    check(Path(sys.argv[1]))

"""Independent acquisition accounting for all public launcher lifetimes."""
from pathlib import Path
from statistics import mean
import json
import re
import sys

from readiness import acquisition, base, classify, read, require


def reconcile(folder):
    # Recover the logical page set from demand, never from launcher output.
    directory = folder if (folder/'decoder.json').is_file() else base/'system'
    model = read(directory/'decoder.json')['admission']['prismModel']
    desired = model['facets']['desiredState']
    graph = read('.local/system/graph.json')
    runs,bill = classify(graph,read('.local/system/stages.json'),read('.local/operands.json')['parameters'],
                         desired['execution']['relations'])
    report = read(folder/'result.json')
    require(report['decoder']==model['modelKappa'],'wrong preparation law')
    firmware = report['candidate']['firmware']
    seal = read(folder/'readiness.json')['seal']
    leases = {}
    for file in sorted(folder.rglob('*.log')):
        text = file.read_text()
        if f'firmware {firmware}\n' not in text:
            continue
        event = acquisition(text,desired['acquisition'],runs,bill)
        key,pages,size,duration = re.findall(
            r'^SEALED (\w+) pages (\d+) bytes (\d+) prepare_seconds ([0-9.]+)$',text,re.M)[0]
        attached = re.findall(r'^ATTACH (\w+) pages (\d+)$',text,re.M)
        require(key==seal and int(pages)==bill['pageCount'] and int(size)==bill['mappingBytes'] and
                attached and set(attached)=={(seal,pages)},'foreign shared projection')
        event.update(preparationSeconds=float(duration),attachments=len(attached))
        leases[file.relative_to(folder).as_posix()] = event
    require({'candidate.log','reverse/candidate.log','stream/candidate.log','stream-reverse/candidate.log',
             'board.log','pressure.log','resume.log','save.log','deferred.log','corrupt.log','boots.log',
             'transfer/restored.log','transfer/denied.log'}<=leases.keys(),'incomplete activation coverage')
    pairs = []
    for order in ('','reverse','stream','stream-reverse'):
        pair = report[order] if order else report
        candidate = pair['candidate']
        previous = pair['previous']
        event = leases[(Path(order)/'candidate.log').as_posix()]
        require(candidate['prepareSeconds']==event['preparationSeconds'],'unbound timing')
        for key in ['privateBytes','sharedBytes','cpus','guestTicksPerSecond','scoresPerReadout','scoreDigests']:
            require(previous[key]==candidate[key],'changed activation workload '+key)
        pairs.append(pair)
    for tag in ['previous','candidate']:
        # Preparation, boot to ready and first prediction have disjoint
        # intervals. The task CPU counter overlaps wall time and stays separate.
        prep = mean(pair[tag]['prepareSeconds'] for pair in pairs)
        boot = mean(pair[tag]['bootSeconds'] for pair in pairs)
        first = mean(pair[tag]['firstSeconds'] for pair in pairs)
        print(tag,len(pairs),'paired trials, mean preparation, boot, first prediction, timed sum',
              *(f'{v:.6f}' for v in (prep,boot,first,prep+boot+first)))
    print(len(leases),'acquisitions,',sum(entry['attachments'] for entry in leases.values()),
          'attachments,',bill['pageCount'],'verified pages per acquisition')


if __name__=='__main__':
    reconcile(Path(sys.argv[1]).resolve())

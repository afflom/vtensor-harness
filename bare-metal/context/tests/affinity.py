"""Qualify acquisition against real Linux CPU grants, without submitting input."""
from pathlib import Path
import argparse
import json
import os
import re
import subprocess
import sys
from readiness import acquisition, base, classify, read, require


def grants():
    available = sorted(os.sched_getaffinity(0))
    cores = {}
    for cpu in available:
        group = Path(f'/sys/devices/system/cpu/cpu{cpu}/topology/thread_siblings_list').read_text().strip()
        cores.setdefault(group,cpu)
    alternatives = [[available[0]],list(cores.values()),available]
    return list({len(cpus):cpus for cpus in alternatives}.values())


def one(text, key):
    value, = re.findall('^'+key+r' (\S+)',text,re.M)
    return value


def record(records, launcher):
    ram,rem = divmod(read(records/'result.json')['candidate']['privateBytes'],1<<20)
    require(not rem,'inexact private grant')
    kept = {'firmware','SEALED','ACQUISITION','ATTACH','TEAM','SURFACE','ADMITTED','DECODER','CONTRACT',
            'image','PHYSICAL','OPERANDS','BINDINGS','PREFIX','READY','boot_seconds','DONE'}
    choices = grants()
    rows = []
    for cpus in choices+choices[::-1]:
        command = ['taskset','--cpu-list',','.join(map(str,cpus)),sys.executable,'-B',launcher,
                   '--trace','--raw','--ram',str(ram),'/quit']
        trial = subprocess.run(command,capture_output=True,text=True,check=True)
        require(not trial.stdout and not re.search('^(REJECT|FAIL|TURN|prediction|CONTINUATION) ',trial.stderr,re.M),
                'unexpected workload')
        lines = [line for line in trial.stderr.splitlines() if line.partition(' ')[0] in kept]
        rows.append(dict(grant=len(cpus),trace=lines))
    return rows


def check(records, rows):
    control = (records/'candidate.log').read_text()
    directory = records if (records/'decoder.json').is_file() else base/'system'
    desired = read(directory/'decoder.json')['admission']['prismModel']['facets']['desiredState']
    runs,bill = classify(read('.local/system/graph.json'),read('.local/system/stages.json'),
                         read('.local/operands.json')['parameters'],desired['execution']['relations'])
    capacities = sorted({item['grant'] for item in rows})
    physical = int(one(control,'TEAM cpus'))
    available = int(one(control,r'ACQUISITION \w+ capacity'))
    require(capacities==sorted({1,physical,available}) and
            [row['grant'] for row in rows]==capacities+capacities[::-1], 'incomplete hardware comparison')
    for row in rows:
        grant = row['grant']
        text = '\n'.join(row['trace'])+'\n'
        plan = acquisition(text,desired['acquisition'],runs,bill)
        require(plan['capacity']==grant and int(one(text,'TEAM cpus'))==min(grant,physical),
                'CPU grant did not reach execution')
        for key in ['firmware','ACQUISITION','SEALED','ATTACH','image','DECODER','SURFACE','CONTRACT',
                    'PHYSICAL ram_bytes','OPERANDS required','BINDINGS active']:
            require(one(text,key)==one(control,key),'changed '+key)
        require(one(text,'DONE requests')=='0' and one(text,'PREFIX')=='0' and
                one(text,'READY')=='Ready','not an empty admission')
        print(grant,'logical CPUs',plan['participants'],'assignments',
              plan['peakPages'],'peak pages',plan['observationNs'],'wall ns',plan['workerCpuNs'],'CPU ns')


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('records',type=Path)
    parser.add_argument('--run',type=Path)
    args = parser.parse_args()
    path = args.records/'affinity.json'
    if args.run:
        result = record(args.records,args.run)
        check(args.records,result)
        with path.open('x') as out:
            json.dump(result,out,indent=2)
            out.write('\n')
    else:
        check(args.records,json.loads(path.read_bytes()))

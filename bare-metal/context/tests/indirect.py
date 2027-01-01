"""Observe linked calls, returns and register transfers outside the guest.

The observer checks order online. Replay checks ownership and conservation
per continuation and CPU, without trusting aggregate coverage counters.
"""
import argparse
from bisect import bisect_right
from collections import Counter
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

from control import WORD, encode, evidence, recover, require
from processor import PROFILE, base, inspect

tests = base/'tests'
observer = tests/'observer.rs'
actions = {'bl':'call', 'blr':'call', 'br':'jump', 'ret':'return'}


def offset(address, origin):
    index, extra = divmod(address-origin, WORD)
    require(not extra and index >= 0, 'unaligned or foreign address')
    return index


def parse(trace, origin):
    lines = trace.splitlines()
    require(lines and lines.pop() == 'done', 'incomplete observer')
    lanes = []
    for row in lines:
        op, *fields = row.split()
        values = list(map(int, fields))
        if op == 'lane':
            cpu, calls, peak, errors, pending = values
            require(cpu == len(lanes) and errors == pending == 0, 'unsettled transfer')
            lanes.append(dict(calls=calls, peak=peak, open=[], edges=[]))
        elif lanes and op == 'open':
            address, = values
            lanes[-1]['open'].append(offset(address, origin))
        elif lanes and op == 'edge':
            source, target, count = values
            lanes[-1]['edges'].append([offset(source, origin), offset(target, origin), count])
        else:
            raise ValueError('unexpected observer event')
    return lanes


def reconcile(graph, lanes, cpus, active):
    spans, ops, launches, summary = graph
    starts = [lo for lo, _ in spans]
    protected = set(launches) | set(launches.values())
    protected.update(row[0] for row in summary.get("outlined", []))
    origin = starts[0]

    def owner(pc):
        index = bisect_right(starts, pc)-1
        require(index >= 0 and pc < spans[index][1], 'unowned destination')
        return starts[index]

    def address(index):
        require(type(index) is int and index >= 0, 'invalid word coordinate')
        return origin+index*WORD

    require(0 < active <= cpus == len(lanes), 'wrong CPU grant')
    seen, pairs, totals = set(), set(), Counter()
    opened = running = 0
    for lane in lanes:
        require(set(lane) == {'calls','peak','open','edges'}, 'unexpected CPU fields')
        calls, peak = lane['calls'], lane['peak']
        require(type(calls) is int and type(peak) is int and
                len(lane['open']) <= peak <= calls and
                bool(calls) == bool(peak) == bool(lane['edges']), 'invalid stack depth')
        running += bool(calls)
        outstanding = Counter(address(index) for index in lane['open'])
        issued, returned = Counter(), Counter()
        prior = None
        for a, b, count in lane['edges']:
            source, target = address(a), address(b)
            edge = (source, target)
            require(type(count) is int and count > 0 and
                    (prior is None or prior < edge), 'invalid edge multiplicity or order')
            prior = edge
            require(source in ops and ops[source][0] in actions, 'unobserved opcode')
            name, expected = ops[source]
            dest = owner(target)
            require(target not in protected, 'boot reentry')
            if name == 'ret':
                require(owner(target-WORD) == dest, 'return beyond caller')
                returned[target] += count
            else:
                require(target == dest or (name == 'br' and owner(source) == dest),
                        'invalid callee entry')
                if name == 'bl':
                    require(expected == target, 'changed call target')
                if name in ('bl', 'blr'):
                    issued[source+WORD] += count
            totals[name] += count
            seen.add(source)
            pairs.add(edge)
        require(calls == sum(issued.values()) and issued == returned + outstanding,
                'incorrect continuation balance')
        opened += sum(outstanding.values())
    require(running == active and lanes[0]['calls'], 'unobserved processor')
    return dict(active=active, open=opened, operations={
        name: dict(available=sum(op == name for op, _ in ops.values()),
                   visited=sum(ops[a][0] == name for a in seen),
                   edges=sum(ops[a][0] == name for a, _ in pairs),
                   executions=totals[name]) for name in actions})


def read(folder, name):
    return json.loads((folder/(name+'.json')).read_bytes())


def outputs(lines):
    return [line for line in lines if line.startswith((
        'firmware ', 'image ', 'PHYSICAL ', 'PLATFORM ', 'PROGRAM ', 'TEAM cpus ',
        'BOOT ', 'OWNERSHIP lines ', 'EXTENT ', 'VALUES ', 'prediction ', 'DONE '))]


def observation(graph, lanes, events, expected):
    require(outputs(events) == outputs(expected), 'changed observed result')
    n, = re.findall(r'^TEAM cpus (\d+) ', '\n'.join(events), re.M)
    workers, = re.findall(r'^TEAM offline (\d+)$', '\n'.join(events), re.M)
    result = reconcile(graph, lanes, int(n), int(workers)+1)
    record = dict(outcome=outputs(events), workers=int(workers), summary=result, lanes=lanes)
    # Keep the join totals from the instrumented run itself. Assignment
    # races make counts from a separate run inapplicable to these edges.
    joins = [line for line in events if line.startswith('TEAM joined ')]
    if joins:
        requests, = re.findall(r'^DONE requests (\d+) ', '\n'.join(events), re.M)
        require(len(joins) == int(requests), 'unaccounted join')
        for line in joins:
            entry = re.fullmatch(r'TEAM joined (\d+) worker_batches (\d+) available (\d+)', line)
            require(entry, 'invalid worker settlement')
            joined, batches, available = map(int, entry.groups())
            require(0 < joined <= int(workers)+1 <= available == int(n) and
                    (not batches or joined > 1), 'invalid worker accounting')
        record['joins'] = joins
    return record


def physical(standalone, image):
    program, = [row.split()[1] for row in standalone['events'] if row.startswith('PROGRAM ')]
    return image[program]


def replay(folder, record, profile, *, live):
    require(set(record) == {'observer','decoder','standalone','processor','control'}, 'observer fields')
    if live:
        require(record['observer'] == sha256(observer.read_bytes()).hexdigest(), 'changed observer')
    disk = read(folder, 'diskless')
    p = record['processor']
    frame = physical(disk, read(folder, 'program-images'))['processor']
    require(p['firmware'] == disk['sha256'] and p['outside'] == frame['outside'] and
            {k:v['sha256'] for k,v in p['processor']['functions'].items()} == frame['functions'],
            'unbound standalone image')
    pressure = (folder/'pressure.log').read_text().splitlines()
    decoder = read(folder,'processor')
    require(pressure[0] == 'firmware '+decoder['firmware'], 'unbound decoder')
    for key, proc, control, reference in (
            ('decoder', decoder, read(folder,'control'), pressure),
            ('standalone', p, record['control'], disk['events'])):
        run = record[key]
        graph = recover(control, proc, profile)
        events = run['outcome']+run.get('joins',[])+['TEAM offline '+str(run['workers'])]
        measured = observation(graph, run['lanes'], events, reference)
        if key == 'decoder' and 'joins' in measured:
            from joined import separation
            measured['separation'] = separation(folder)
        require(measured == run, 'changed observation')
        print(key, json.dumps(measured['summary']))


def environment(root, plugin, graph):
    sites = root/'sites'
    with sites.open('x') as out:
        for pc,(name,_) in sorted(graph[1].items()):
            if name in actions:
                fields = [pc, actions[name]]
                if actions[name] == 'call':
                    fields.append(pc+WORD)
                print(*fields, file=out)
    qemu = 'qemu-system-aarch64'
    binary = shutil.which(qemu)
    require(binary is not None, 'missing QEMU')
    (root/qemu).symlink_to(tests/'observe.sh')
    return dict(os.environ, PATH=str(root)+os.pathsep+os.environ['PATH'],
                PRISM_CONTROL_SITES=str(sites), PRISM_CONTROL_REPORT=str(root/'profile'),
                PRISM_QEMU=str(Path(binary).resolve()), PRISM_OBSERVER=str(plugin))


def standalone(data, image):
    checked, origin, funcs, text, outside, _, _ = inspect(data, (image['bank'],image['stack']))
    proc = dict(firmware=sha256(data).hexdigest(), processor=checked, origin=origin, outside=outside)
    return proc, evidence(data,text,funcs,checked,PROFILE)


def verify_linked(folder, program, data, image):
    # Topology attachment leaves the linked text and processor words intact.
    # Regenerate every site from the unextended executable before archiving.
    disk = read(folder,'diskless')
    if 'PROGRAM '+program in disk['events']:
        receipt = read(folder,'indirect')
        proc, control = standalone(data, image)
        for linked, booted, key in [(proc,receipt['processor'],'firmware'),
                                    (control,receipt['control'],'image')]:
            require(linked[key] == image['sha256'] and booted[key] == disk['sha256'],
                    'wrong linked or topology-attached digest')
            require(linked == {**booted,key:linked[key]}, 'changed standalone instruction graph')


def collect(folder, candidate, tmp):
    from launcher import record as package
    launcher = candidate/'prism-board-chat.pyz'
    require(package(launcher) == read(folder,'launcher'), 'different guest launcher')
    plugin = tmp/'observer.so'
    subprocess.run(['rustc','--edition=2021','-O','-Dwarnings','-Coverflow-checks=yes',
                    '--crate-type','cdylib',observer,'-o',plugin],check=True)
    report = dict(observer=sha256(observer.read_bytes()).hexdigest())
    root = tmp/'standalone'
    root.mkdir()
    reference = read(folder,'diskless')
    image = physical(reference, read(folder,'program-images'))
    data = (candidate/'prism-linear.elf').read_bytes()
    require(sha256(data).hexdigest() == reference['sha256'], 'wrong standalone executable')
    proc,control = standalone(data, image)
    report.update(processor=proc, control=control)
    graph = recover(control, proc, PROFILE)
    run = json.loads(subprocess.check_output(
        [sys.executable,'-B',tests/'diskless.py',root/'standalone.elf'],
        env=environment(root,plugin,graph), cwd=base))
    require(all(run[k] == reference[k] for k in ('sha256','bytes','launch')), 'different standalone boot')
    lanes = parse((root/'profile').read_text(),proc['origin'])
    report['standalone'] = observation(graph, lanes, run['events'], reference['events'])

    root = tmp/'decoder'
    root.mkdir()
    proc = read(folder,'processor')
    control = read(folder,'control')
    from processor import audit
    require(audit(base/'image/kernel.elf',control=True) == control, 'wrong linked control graph')
    graph = recover(control,proc,PROFILE)
    shutil.copyfile(folder/'board.log',root/'board.log')
    subprocess.run([sys.executable,'-B',tests/'pressure.py',root,'--launcher',launcher,
                    '--matched',folder/'pressure.log'],env=environment(root,plugin,graph),cwd=base,check=True)
    lanes = parse((root/'profile').read_text(),proc['origin'])
    report['decoder'] = observation(graph, lanes, (root/'pressure.log').read_text().splitlines(),
                                    (folder/'pressure.log').read_text().splitlines())
    from joined import separation
    report['decoder']['separation'] = separation(folder)
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    parser.add_argument('--record',type=Path,metavar='CANDIDATE')
    args = parser.parse_args()
    folder = args.directory.resolve()
    if args.record:
        with TemporaryDirectory() as tmp:
            report = collect(folder, args.record.resolve(), Path(tmp))
        replay(folder, report, PROFILE, live=True)
        with (folder/'indirect.json').open('x') as handle:
            head = {key:report[key] for key in ('observer','processor')}
            print(json.dumps(head,indent=2).removesuffix('\n}')+',',file=handle)
            print('  "control": '+encode(report['control'])+',',file=handle)
            for key in ['standalone','decoder']:
                run = report[key]
                lanes = run.pop('lanes')
                print('  '+json.dumps(key)+': '+json.dumps(run,indent=2).removesuffix('\n}')+',',file=handle)
                print('  "lanes": [',file=handle)
                print(',\n'.join('    '+json.dumps(lane,separators=(',',':')) for lane in lanes),file=handle)
                print('  ]}',end=',\n' if key == 'standalone' else '\n',file=handle)
            print('}',file=handle)
    else:
        replay(folder, read(folder,'indirect'), PROFILE, live=True)

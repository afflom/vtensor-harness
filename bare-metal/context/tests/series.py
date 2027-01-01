"""Verify the complete comparison chain from firmware receipts and current admission."""
from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256
import argparse
import json
import subprocess
import sys

base = Path(__file__).resolve().parents[1]
checks = base/'checks'


def current():
    decoder = json.loads((checks/'provider.json').read_bytes())['decoder']
    matches = [path.parent for path in checks.glob('*/result.json')
               if json.loads(path.read_bytes())['decoder'] == decoder]
    if len(matches) != 1:
        raise ValueError('expected one qualification for the admitted decoder')
    return matches[0]


def compare(script, args, receipt):
    result = subprocess.check_output([sys.executable, '-B', base/'tests'/script, *args], cwd=base)
    if result != receipt.read_bytes():
        raise ValueError(('changed qualification', receipt.name, receipt.parent.name))


def compare_instructions(path, previous):
    prior_isa = previous/'residue-isa.json'
    if prior_isa.exists() and (path/'control-residue-isa.json').read_bytes() != prior_isa.read_bytes():
        raise ValueError('control residue program differs from prior candidate')
    audit = path/'control-instructions.json'
    report = path/'instructions.json'
    if report.exists() and any('horizontalAdds' in w for w in json.loads(report.read_bytes())['workers']):
        control = json.loads(audit.read_bytes())
        prior = json.loads((previous/'instructions.json').read_bytes())
        if any(control[k] != prior[k] for k in ['firmware','decoder']):
            raise ValueError('different control binding')
        for old,new in zip(prior['workers'],control['workers'],strict=True):
            if any(new[k] != value for k,value in old.items()):
                raise ValueError('different control instructions')
            for field in ['horizontalAdds','vectorGainAdds']:
                if not 0 <= new[field] <= new['instructions']:
                    raise ValueError('impossible instruction count')


def compare_control(run, earlier):
    # Ordered scores and numerical demand belong to the control firmware.
    # Timing and load are observations of the new run.
    for left, right in [(run, earlier)] + (
            [(run['stream'], earlier['stream'])] if 'stream' in earlier else []):
        for field in ('firmware', 'scoresPerReadout', 'scoreDigests', 'streamedBlocks'):
            if left['previous'][field] != right['candidate'][field]:
                raise ValueError(('comparison baseline changed', field))


def verify_extraction(directory, previous):
    """Verify an isolated projection independently of compiler and model names."""
    def read(d, name):
        return json.loads((d/(name+'.json')).read_bytes())
    if not all((d/'continuation.json').exists() for d in (directory,previous)):
        return
    old,new=(read(d,'continuation') for d in (previous,directory))
    # Discover extracted modules by their proof shape. The old source,
    # residual adapter and emitted unit are selected by their addresses.
    def projections(record):
        return {k for k,v in record.get('witness',{}).items()
                if isinstance(v,dict) and ({'unit','adapter','prior'} <= v.keys()
                    or {'bindings','projections','price'} <= v.keys())}
    earlier,later=map(projections,(old,new))
    if earlier-later:
        raise ValueError('lost extraction evidence')
    added=later-earlier
    if not added:
        return
    def rule(d):
        path=base/'system' if d==current() else d
        return read(path,'decoder')['admission']['prismModel']['facets']['desiredState']['execution']
    def unique(entries,digest):
        names=[k for k,value in entries.items() if value==digest]
        if len(names)!=1:
            raise ValueError(('missing or ambiguous projection address',digest))
        return names[0]
    before,after=rule(previous),rule(directory)
    plan=read(directory,'planning')['artifacts']
    recording=read(directory,'recording')
    for relation in sorted(added):
        evidence=new['witness'].pop(relation)
        rules=after['equivalence']['substitutions']
        if 'projections' in evidence:
            rules.pop(unique(rules,evidence))
            archived=read(previous,'recording')
            for file,(prior,active) in evidence['bindings'].items():
                if old['artifacts'][file]!=prior or new['artifacts'][file]!=active or prior==active:
                    raise ValueError('unverified support reader')
                new['artifacts'][file]=prior
                body=recording.pop(file)
                if file.startswith('.local/system/'):
                    name=Path(file).stem
                    if plan[name]!=dict(address=active,bytes=len(body.encode())):
                        raise ValueError('wrong replacement body')
                    plan[name]=dict(address=prior,bytes=len(archived[file].encode()))
                if file in archived:
                    recording[file]=archived[file]
            for unit,digest in evidence['projections'].items():
                item=plan.pop(Path(unit).stem)
                size=len(recording.pop(unit).encode())
                if new['artifacts'].pop(unit)!=digest or item!=dict(address=digest,bytes=size):
                    raise ValueError('unbound support body')
            continue
        adapter=unique(old['artifacts'],evidence['prior'])
        # An addressed physical projection has its own receipt in planning.
        # Find it by the complete relation, independently of the label used
        # by the witness. Recorded demand graphs also carry the source text.
        physical='projection' in evidence
        if physical:
            rules.pop(unique(rules,evidence))
            reader,output=evidence['current'],evidence['projection']
            if adapter in recording:
                archived=read(previous,'recording')
                if recording[adapter]==archived[adapter]:
                    raise ValueError('unchanged recorded adapter')
                recording[adapter]=archived[adapter]
        else:
            changed=rules.pop(relation)
            if evidence['resolution']!=changed['resolution']:
                raise ValueError('unbound demand definition')
            reader,output=evidence['adapter'],evidence['unit']
        if adapter!=unique(new['artifacts'],reader):
            raise ValueError('wrong adapter for demand extraction')
        unit=unique(new['artifacts'],output)
        if physical and (adapter,unit)!=(evidence['adapter'],evidence['unit']):
            raise ValueError('different physical bindings')
        if unit in old['artifacts'] or unit==adapter:
            raise ValueError('aliased demand projection')
        old['artifacts'].pop(adapter)
        new['artifacts'].pop(adapter)
        new['artifacts'].pop(unit)
        target=unique({k:v['address'] for k,v in plan.items()},output)
        artifact=plan.pop(target)
        if unit!='.local/system/'+target+'.rs' or not artifact['bytes']>0:
            raise ValueError('different projected unit')
        if not physical:
            body=recording.pop(unit)
            recording.pop(adapter)
            if artifact!=dict(bytes=len(body.encode()),address=output):
                raise ValueError('different projected body')
    if before.pop('implementation')==after.pop('implementation') or before!=after:
        raise ValueError('undeclared change during demand extraction')
    if recording!=read(previous,'recording'):
        raise ValueError('other projection changed during demand extraction')
    if plan!=read(previous,'planning')['artifacts']:
        raise ValueError('unrelated executable changed during demand extraction')
    for a,b,key in [(old,new,'surfaceId'),(old['witness'],new['witness'],'rule')]:
        if a.pop(key)==b.pop(key):
            raise ValueError(('unchanged physical identity',key))
    if old!=new:
        raise ValueError('changed logical identity during demand extraction')
    print('Bound',sorted(added),'to',len(plan),'unchanged projections and',
          len(new['witness']['members']),'unchanged state contracts')


def verify_order_transition(directory, previous):
    """Separate changes of physical order from logical state changes."""
    def read(d, name):
        return json.loads((d/(name+'.json')).read_bytes())
    if not all((d/'continuation.json').exists() for d in (directory, previous)):
        return
    records = [read(d, 'continuation') for d in (previous, directory)]
    if not all('residency' in r['witness'] for r in records):
        return

    def split(d):
        path = base/'system' if d == current() else d
        graph = read(path, 'decoder')['admission']['prismModel']['facets']['desiredState']['execution']
        domain = graph['equivalence']['substitutions']['residency']['domain']
        return graph, domain

    (before, old), (after, new) = map(split, (previous, directory))
    stages = []
    for domain in (old, new):
        has_cut = 'frontier' in domain['graphs']['settle']['nodes']
        if has_cut and 'order' not in domain:
            raise ValueError('unordered retirement frontier')
        stages.append(('order' in domain, has_cut))
    if stages[0] == stages[1]:
        return
    adding_cut = stages == [(True, False), (True, True)]
    if adding_cut:
        # Erase only the reduction, the ordered cut, and the new edges
        # they subdivide. Require identical sorting and release semantics.
        nodes = new['graphs']['settle']['nodes']
        removed = {key: nodes.pop(key) for key in ('floor', 'bound', 'frontier')}
        nodes['owners']['prior'] = removed['floor']['prior']
        nodes['sort']['prior'] = removed['bound']['prior']
        branch = nodes['owners']['body']['nodes']
        branch['members']['prior'] = branch.pop('released')['prior']
        rows = branch['members']['body']['nodes']
        rows['candidate']['prior'] = rows.pop('limit')['prior']
    elif stages == [(False, False), (True, False)]:
        new.pop('order')
        new['graphs'].pop('compare')
        new['graphs']['settle']['nodes'].pop('sort')
    else:
        raise ValueError('lost or skipped ordering evidence')
    programs = []
    for d, graph, domain, record in zip((previous,directory), (before,after), (old,new), records):
        nodes = domain['graphs']['settle']['nodes']
        if not adding_cut:
            for key in ('candidates', 'owners', 'ranking'):
                nodes.pop(key)
        if nodes['repay'].pop('bind')[-2:] != ['base','key']:
            raise ValueError('wrong retirement coordinate')
        rule = graph['equivalence']['substitutions']['residency']
        witness = record['witness']['residency']
        if witness.pop('resolution') != rule.pop('resolution'):
            raise ValueError('unbound ordering graph')
        witness.pop('count')
        graph.pop('implementation')
        record.pop('surfaceId')
        record['witness'].pop('rule')
        files = read(d, 'recording')
        plan = read(d, 'planning')['artifacts']
        for key, path in [('unit','.local/system/residency.rs'), ('adapter','src/reuse.rs')]:
            if key == 'adapter' and adding_cut:
                continue
            digest = witness.pop(key)
            if record['artifacts'].pop(path) != digest:
                raise ValueError('changed store evidence')
            body = files.pop(path)
            if key == 'unit' and plan.pop('residency') != dict(bytes=len(body.encode()), address=digest):
                raise ValueError('unverified ordering executable')
        programs.append((graph,record,files,plan))
    if programs[0] != programs[1]:
        raise ValueError('non-ordering change during physical permutation')
    change = 'sufficient prefix' if adding_cut else 'exact rate ordering'
    print('Reconciled', change, 'with unchanged owners, withdrawals and continuation identities')


def verify_branch_transition(directory, previous):
    """Check the expansion of the sequence graph independently of its compiler."""
    def read(root, name):
        return json.loads((root/(name+'.json')).read_bytes())
    def domain(root):
        path=root if (root/'decoder.json').exists() else base/'system'
        program=read(path,'decoder')['admission']['prismModel']['facets']['desiredState']['execution']
        return program['equivalence']['substitutions']['frontier']['domain']
    if not (directory/'continuation.json').exists() or not (previous/'continuation.json').exists():
        return
    old, new = (read(d,'continuation') for d in (previous,directory))
    if not all('frontier' in r.get('witness',{}) for r in (old,new)):
        return
    origin, candidate = domain(previous),domain(directory)
    observation='readout' in candidate and 'readout' not in origin
    if observation:
        if 'choice' in old['witness']['frontier'] or 'choice' not in new['witness']['frontier']:
            raise ValueError('unbound readout transition')
        candidate.pop('readout')
        if candidate['lifecycle'].pop('returns')!={'predict':'Active'}:
            raise ValueError('unsettled observation')
        for op in ('resolveOne','evaluate','choose','fingerprint','prediction','send'):
            candidate['lifecycle']['requires'].pop(op)
        added={'predict'}
    elif 'custody' in candidate['lifecycle'] and 'custody' not in origin['lifecycle']:
        candidate['lifecycle'].pop('custody')
        for op in ('generate','replay'):
            candidate['lifecycle']['requires'].pop(op)
        added={'infer','complete'}
    else:
        return
    if set(candidate['graphs'])-set(origin['graphs'])!=added:
        raise ValueError('incomplete sequence projection')
    for name in added:
        candidate['graphs'].pop(name)
        candidate['lifecycle']['entry'].pop(name)
    if candidate!=origin:
        raise ValueError('original sequence graph changed during branch extraction')
    unit,caller='.local/system/frontier.rs','src/decode.rs'
    plans,records=[],[]
    for d,r in [(previous,old),(directory,new)]:
        plan=read(d,'planning')['artifacts']
        record=read(d,'recording')
        proof=r['witness'].pop('frontier')
        body=record.pop(unit)
        if plan.pop('frontier')!=dict(bytes=len(body.encode()),address=proof['projection']):
            raise ValueError('unbound branch module')
        if proof['caller']!=r['artifacts'].pop(caller) or proof['projection']!=r['artifacts'].pop(unit):
            raise ValueError('unbound sequence methods')
        if proof['caller']!=r['witness']['recording']['after'].pop(caller):
            raise ValueError('unbound request caller')
        if observation:
            adapter,rank='src/selection.rs','.local/system/winner.rs'
            address=r['artifacts'].pop(adapter)
            if d==previous:
                if address!=new['witness']['frontier']['choice']['prior']:
                    raise ValueError('incorrect rank predecessor')
            else:
                choice=proof['choice']
                if address!=choice['adapter'] or choice['unit']!=r['artifacts'].pop(rank):
                    raise ValueError('unbound rank artifact')
                actual=d/'selection.rs' if (d/'selection.rs').exists() else base/adapter
                if record.pop(adapter)!=actual.read_text():
                    raise ValueError('unbound selection adapter')
                if plan.pop('winner')!=dict(bytes=len(record.pop(rank).encode()),address=choice['unit']):
                    raise ValueError('unbound rank projection')
        plans.append(plan)
        records.append((body,record.pop(caller),record,proof))
    first,second=records
    if not second[0].startswith(first[0].removesuffix('}\n')) or first[1]==second[1]:
        raise ValueError('generated sequence methods changed')
    if first[2]!=second[2] or plans[0]!=plans[1]:
        raise ValueError('unrelated executable changed during branch extraction')
    if first[3]['previous']!=second[3]['previous'] or second[3]['count']<=first[3]['count']:
        raise ValueError('unverified sequence lineage')
    for a,b,key in [(old,new,'surfaceId'),(old['witness'],new['witness'],'rule')]:
        if a.pop(key)==b.pop(key):
            raise ValueError(('unchanged physical identity',key))
    if old!=new:
        raise ValueError('unexpected continuation change during branch extraction')
    print('Bound observation to' if observation else 'Bound both request entry points to',len(new['witness']['members']),'unchanged state contracts')


def verify_frontier_transition(directory, previous):
    """Resolve both sides against the immediate control, independently of the emitter."""
    def read(root, name):
        return json.loads((root/(name+'.json')).read_bytes())
    if not (directory/'continuation.json').exists():
        return
    new=read(directory,'continuation')
    if 'frontier' not in new.get('witness',{}):
        return
    old=read(previous,'continuation')
    if 'frontier' in old['witness']:
        return
    unit,caller='.local/system/frontier.rs','src/decode.rs'
    proof=new['witness'].pop('frontier')
    plan=read(directory,'planning')['artifacts']
    added=plan.pop('frontier')
    source=read(directory,'recording')
    generated=source.pop(unit)
    prior=read(previous,'recording')
    if plan!=read(previous,'planning')['artifacts'] or added!=dict(
            bytes=len(generated.encode()),address=proof['projection']):
        raise ValueError('unrelated executable changed in region projection')
    if source.pop(caller)==prior.pop(caller) or source!=prior:
        raise ValueError('unexpected caller change in region projection')
    if new['artifacts'].pop(unit)!=proof['projection']:
        raise ValueError('unbound region projection')
    for obj,key in [(old,'previous'),(new,'caller')]:
        if obj['artifacts'].pop(caller)!=proof[key] or (
                obj['witness']['recording']['after'].pop(caller)!=proof[key]):
            raise ValueError('incorrect recording authority for sequence')
    for a,b,key in [(old,new,'surfaceId'),(old['witness'],new['witness'],'rule')]:
        if a.pop(key)==b.pop(key):
            raise ValueError(('unchanged physical identity',key))
    if old!=new:
        raise ValueError('unexpected change to sequence continuation')
    print('Checked one new causal projection and',len(plan),'unchanged executable projections')


def verify_domain_transition(directory, previous):
    """A change of derivation alone must not add a state equivalence."""
    def document(root):
        path=root/'decoder.json'
        return json.loads((path if path.exists() else base/'system/decoder.json').read_bytes())['admission']['prismModel']

    def traversal(root):
        program=document(root)['facets']['desiredState']['execution']
        return program.get('equivalence',{}).get('substitutions',{}).get('walk')

    if not traversal(directory) or traversal(previous):
        return
    if document(directory)['modelKappa']==document(previous)['modelKappa']:
        raise ValueError('missing admission for new ordered domain')
    def programs(root):
        return json.loads((root/'planning.json').read_bytes())['artifacts']
    if programs(directory)!=programs(previous):
        raise ValueError('executable projection changed during domain substitution')
    for name in ['recording.json','workloads.rs','regions.json']:
        if (directory/name).read_bytes() != (previous/name).read_bytes():
            raise ValueError(('changed execution during domain substitution',name))
    old=json.loads((previous/'continuation.json').read_bytes())
    new=json.loads((directory/'continuation.json').read_bytes())
    for a,b,key in [(old,new,'surfaceId'),(old['witness'],new['witness'],'rule')]:
        if a.pop(key)==b.pop(key):
            raise ValueError(('missing new derivation',key))
    if new!=old:
        raise ValueError('causal dependency changed across ordered domain substitution')
    print('Preserved',len(new['witness']['members']),'continuation contracts under a new traversal derivation')


def verify_recording_transition(directory, previous):
    """Check the inverse against the immediate control on first introduction."""
    if not (directory/'recording.json').exists() or (previous/'recording.json').exists():
        return
    old=json.loads((previous/'continuation.json').read_bytes())
    now=json.loads((directory/'continuation.json').read_bytes())
    proof=now['witness']['recording']
    if set(old['artifacts']) != set(now['artifacts']):
        raise ValueError('different execution inputs across recording proof')
    changed={k for k,v in old['artifacts'].items() if v!=now['artifacts'][k]}
    for field,version in [('before',old),('after',now)]:
        if proof[field]!={k:version['artifacts'][k] for k in changed}:
            raise ValueError('incomplete state recording evidence')
    inherited=[]
    for entry in now['witness']['members']:
        row=dict(entry)
        if not row.pop('captured'):
            inherited.append(row)
        elif entry['contract']!=now['continuation']:
            raise ValueError('unexpected recording implementation')
    if inherited!=old['witness']['members'] or old['continuation']==now['continuation']:
        raise ValueError('inconsistent recording lineage')
    print('Reconciled',len(changed),'recording substitutions with',len(inherited),'earlier contracts')


def verify_boot_transition(directory, previous):
    """A changed physical ABI must preserve precisely the certified class."""
    old=json.loads((previous/'continuation.json').read_bytes())
    now=json.loads((directory/'continuation.json').read_bytes())
    program=json.loads((previous/'result.json').read_bytes())
    evidence=now['witness']['platform']
    predecessor=evidence['predecessors'][0]
    prior=dict(identity=program['platform'],stamp=old['artifacts']['.local/system/platform.rs'])
    if 'readers' in predecessor:
        prior['readers']={name:old['artifacts'][name] for name in evidence['bindings']}
    if predecessor!=prior:
        raise ValueError('disconnected boot predecessor')
    for name,(origin,linked) in evidence['bindings'].items():
        before=prior['readers'][name] if 'readers' in prior else origin
        if (before not in (origin,linked) or
                (old['artifacts'][name],now['artifacts'][name])!=(before,linked)):
            raise ValueError('unverified physical reader change')
    def check(members):
        seen={item['contract'] for item in members}
        inherited={item['contract'] for item in old['witness']['members']}
        if (seen!=inherited|{now['continuation']} or len(members)!=len(seen)
                or now['continuation'] in inherited):
            raise ValueError('incomplete or ungrounded boot equivalence')
    members=now['witness']['members']
    check(members)
    for i in range(len(members)):
        try:
            check(members[:i]+members[i+1:])
        except ValueError:
            continue
        raise ValueError('unbound continuation class member')
    print('Verified',len(members)-1,'predecessor contracts across the boot transition')


def cursor_demand(directory, filename):
    """Compare semantic inputs and physical grants across changed program addresses."""
    trials = json.loads((directory/filename).read_bytes())
    programs = json.loads((directory/'programs.json').read_bytes())
    rows = [r for r in programs['results'] if r['program'] in trials]
    demand = {(r['model'], r['workload'], r['observation']):
              (trials[r['program']]['launch'], trials[r['program']]['inputs']) for r in rows}
    if not demand or len(demand) != len(rows) or len(rows) != len(trials):
        raise ValueError('unbound or duplicate cursor observation')
    return demand


def verify_frames(directory, previous, live, ordered):
    from programs import validate
    from placement import check
    disk = directory/'diskless.json'
    if not live and not disk.exists() and not (directory/'programs.json').exists():
        return
    events = json.loads(disk.read_bytes())['events']
    addresses = [line.split()[1] for line in events if line.startswith('PROGRAM ')]
    if not addresses and not live and not (directory/'programs.json').exists():
        return
    programs = json.loads((directory/'programs.json').read_bytes())
    run = json.loads((directory/'result.json').read_bytes())
    if programs['platform'] != run['platform'] or len(addresses)!=1 or addresses[0] not in {
            row['program'] for row in programs['results']}:
        raise ValueError('unbound diskless program')
    linked = validate(directory)[addresses[0]]
    check('\n'.join(events),(linked['bank'],linked['stack']))
    if live or (directory/'lease').exists():
        subprocess.run([sys.executable,'-B',base/'tests/pressure_pair.py',directory],cwd=base,check=True)
    if directory in ordered:
        subprocess.run([sys.executable,'-B',base/'tests/cursor.py',directory],cwd=base,check=True)
        if previous not in ordered:
            subprocess.run([sys.executable,'-B',base/'tests/cursor.py',previous,'--control'],cwd=base,check=True)
            if cursor_demand(previous,'cursor-control.json') != cursor_demand(directory,'cursor.json'):
                raise ValueError('changed cursor demand or machine grant')
    elif (directory/'cursor.json').exists():
        raise ValueError('cursor observation without a grant')
    if live or (directory/'standalone.json').exists():
        subprocess.run([sys.executable,'-B',base/'tests/standalone.py',directory],cwd=base,check=True)
    subprocess.run([sys.executable,'-B',base/'tests/frame_pressure.py',directory],cwd=base,check=True)
    subprocess.run([sys.executable,'-B',base/'tests/streaming.py',previous,directory],cwd=base,check=True)


def physical(directory,record):
    """Compare linked bodies under one platform across independent models."""
    from programs import validate
    programs=validate(directory)
    # Only these entry points branch to an application-dependent symbol.
    facts=record['processor']['functions']
    local=set(facts)-{'reset','prism_worker_boot'}
    expected={key:facts[key]['sha256'] for key in local}
    for image in programs.values():
        linked=image['processor']['functions']
        if set(linked)!=set(facts) or {k:linked[k] for k in local}!=expected:
            raise ValueError('workload altered shared board operations')
    print('Matched',len(local),'board functions across the decoder and',len(programs),'independent images')


def verify(linked):
    head = current()
    if linked:
        subprocess.run([sys.executable,'-B',base/'tests/test_transfer_law.py'],cwd=base,check=True)
        subprocess.run([sys.executable,'-B',base/'tests/translation.py',head],cwd=base,check=True)
    subprocess.run([sys.executable,'-B',base/'tests/directory.py','--challenge',head/'directory.json'],
                   cwd=base,check=True)
    inventory=[sys.executable,'-B',base/'tests/completion.py',head]
    with TemporaryDirectory() as scratch:
        agenda=Path(scratch)/'agenda.json'
        stream=Path(scratch)/'effects.ndjson'
        source=['--image',base/'image/kernel.elf','--effects',stream] if linked else []
        subprocess.run(inventory+['--agenda',agenda]+source,cwd=base,check=True)
        if linked:
            subprocess.run(['node',base/'tests/replay-effects.mjs',head/'completion.json',stream],
                           cwd=base,check=True)
            subprocess.run([sys.executable,'-B',base/'tests/test_emission.py',head/'completion.json',stream],
                           cwd=base,check=True)
        subprocess.run(['node',base/'tests/test_physical_frame.mjs',head/'completion.json'],cwd=base,check=True)
        compare('antecedents.py',[agenda,head/'completion.json'],head/'antecedents.md')
    subprocess.run([sys.executable,'-B',base/'tests/test_antecedents.py'],cwd=base,check=True)
    subprocess.run([sys.executable,'-B',base/'tests/test_demand.py'],cwd=base,check=True)
    subprocess.run([sys.executable,'-B',base/'tests/test_contexts.py'],cwd=base,check=True)
    subprocess.run([sys.executable,'-B',base/'tests/test_completion.py',head],cwd=base,check=True)
    subprocess.run([sys.executable,'-B',base/'tests/launcher.py',head] +
                   (['--linked'] if linked else []),cwd=base,check=True)
    binding = ["node", base/"tests/bindings.mjs", head]
    subprocess.run(binding + (["--linked"] if linked else []), cwd=base, check=True)
    subprocess.run([sys.executable, '-B', base/'tests/placement.py', head] +
                   (['--linked'] if linked else []), cwd=base, check=True)
    plans = ['node', base/'tests/residue-plan.mjs']
    if subprocess.check_output(plans + (['--linked'] if linked else []), cwd=base) != (head/'residues.json').read_bytes():
        raise ValueError('different residue plan')
    carriers = ['node', base/'tests/carriers.mjs', '--evidence']
    if subprocess.check_output(carriers + (['--linked'] if linked else []), cwd=base) != (head/'carriers.json').read_bytes():
        raise ValueError('different signed integer plan')
    subprocess.run(['node',base/'tests/guard.mjs',head] + (['--linked'] if linked else []),cwd=base,check=True)
    from compiler_inputs import check as check_inputs
    check_inputs(head,json.loads((head/'compiler-inputs.json').read_bytes()),['guest'] if linked else [])
    if linked:
        vocabulary = subprocess.check_output(['node',base/'tests/vocabulary.mjs'],cwd=base)
        if vocabulary != (head/'vocabulary.json').read_bytes():
            raise ValueError('different lexical reference observations')
        from indirect import replay as replay_indirect
        from processor import PROFILE
        replay_indirect(head,json.loads((head/'indirect.json').read_bytes()),PROFILE,live=True)
        from transfer import check as verify_transfer, provenance
        verify_transfer(head)
        from methods import check as verify_methods
        verify_methods(head,base/'image/kernel.elf')
        from preparation import reconcile
        reconcile(head)
        subprocess.run([sys.executable,'-B',base/'tests/affinity.py',head],cwd=base,check=True)
        subprocess.run([sys.executable,'-B',base/'tests/lifetimes.py',head,'--check-only'],cwd=base,check=True)
        by_firmware = {json.loads(file.read_bytes())['candidate']['firmware']:file.parent
                       for file in checks.glob('*/result.json')}
        provenance(head,by_firmware)
        subprocess.run(['node',base/'tests/planning.mjs',head/'planning.json'],cwd=base,check=True)
        compare('readiness.py', ['--linked'], head/'readiness.json')
        compare('instructions.py', [], head/'instructions.json')
        compare('alphabet.py', [], head/'alphabet.json')
        compare('residue_isa.py', [], head/'residue-isa.json')
        compare('processor.py', [], head/'processor.json')
        compare('processor.py', ['--control'], head/'control.json')
        compare('dispatch.py', [], head/'dispatch.json')
        compare('dma.py', [], head/'dma.json')
        compare('partition.py', [], head/'partition.json')
        physical(head,json.loads((head/'processor.json').read_bytes()))
        compare('footprint.py', [], head/'footprint.json')
        subprocess.run(['node',base/'tests/observations.mjs',head],cwd=base,check=True)
        return
    variants=[base/'system/board.json', *checks.glob('*/board.json')]
    boards={sha256(data).hexdigest():data for data in (file.read_bytes() for file in variants)}
    by_image = {}
    ordered = set()
    projected = set()
    folders = {}
    accounted = 0
    for result in checks.glob('*/result.json'):
        directory = result.parent
        live = directory == head
        if (directory/'provider.json').exists() == live or (directory/'decoder.json').exists() == live:
            raise ValueError(('invalid archived pins', directory.name))
        compare('qualification.py', [directory] if live else [directory,'--archive'], result)
        if (directory/'continuation.json').exists() and 'algebra' in json.loads((directory/'continuation.json').read_bytes())['witness']:
            compare('economy.py', [directory], directory/'economy.json')
        if live or (directory/'readiness.json').exists():
            compare('readiness.py', [] if live else ['--archive', directory], directory/'readiness.json')
        run = json.loads(result.read_bytes())
        if live or (directory/'footprint.json').exists():
            from costs import compare as request_costs
            accounted += len(request_costs(directory)['requests'])
        model_dir = base/'system' if live else directory
        model = json.loads((model_dir/'decoder.json').read_bytes())['admission']['prismModel']
        if 'acquisition' in model['facets']['desiredState']:
            from preparation import reconcile
            reconcile(directory)
            subprocess.run([sys.executable,'-B',base/'tests/affinity.py',directory],cwd=base,check=True)
            subprocess.run([sys.executable,'-B',base/'tests/lifetimes.py',directory,'--check-only'],cwd=base,check=True)
        if 'equivalence' in model['facets']['desiredState']['execution']:
            from transfer import check as verify_transfer
            verify_transfer(directory)
            substitutions = model['facets']['desiredState']['execution']['equivalence']['substitutions']
            if 'residency' in substitutions:
                from ledger import check as check_ledger
                check_ledger(directory)
            if 'products' in substitutions:
                from methods import check as verify_methods
                verify_methods(directory)
            if 'alphabet' in model['facets']['desiredState']['execution']['equivalence']['substitutions']:
                from alphabet import verify as verify_alphabet
                verify_alphabet(directory,model)
        if 'residues' in model['facets']['desiredState']['execution']:
            subprocess.run([sys.executable,'-B',base/'tests/residues.py',directory,model_dir/'decoder.json'],
                           cwd=base,check=True)
        if 'evolution' in model['facets']['desiredState']['execution']:
            subprocess.run([sys.executable,'-B',base/'tests/evolution.py',directory,model_dir/'decoder.json'],
                           cwd=base,check=True)
        if 'streams' in model['facets']['desiredState']['execution']:
            subprocess.run([sys.executable,'-B',base/'tests/streams.py',directory,model_dir/'decoder.json'],
                           cwd=base,check=True)
        if 'scalars' in model['facets']['desiredState']['execution']:
            subprocess.run([sys.executable,'-B',base/'tests/phases.py',directory,model_dir/'decoder.json'],
                           cwd=base,check=True)
        if 'integer' in model['facets']['desiredState']['execution']:
            subprocess.run([sys.executable, '-B', base/'tests/targets.py', directory,
                            '--replay', directory/'cpu-reverse'], cwd=base, check=True)
            subprocess.run([sys.executable, '-B', base/'tests/integer.py', directory, model_dir/'decoder.json'],
                           cwd=base, check=True)
        if 'ordered' in model['facets']['desiredState']['execution']:
            subprocess.run([sys.executable, '-B', base/'tests/ordered.py', directory], cwd=base, check=True)
        if 'activations' in model['facets']['desiredState']['execution']:
            subprocess.run([sys.executable, '-B', base/'tests/targets.py', directory,
                            '--replay', directory], cwd=base, check=True)
        key = run['candidate']['firmware']
        if live or (directory/'processor.json').exists():
            from processor import validate
            from placement import check
            processor = json.loads((directory/'processor.json').read_bytes())
            pins=json.loads(((checks if live else directory)/'provider.json').read_bytes())
            source=boards[pins['platformRecord']]
            admission=json.loads(source)['admission']
            execution = admission['prismModel']['facets']['desiredState']['execution']
            if 'bankProjection' in execution:
                projected.add(directory)
                from bank_guest import verify as verify_boot
                verify_boot(json.loads((directory/'diskless.json').read_bytes()),
                            json.loads((directory/'bank-refusals.json').read_bytes()))
            if 'observation' in execution.get('frames', {}):
                ordered.add(directory)
            if admission['modelKappa']!=run['platform']:
                raise ValueError('unbound processor grant')
            if 'extents' in admission['prismModel']['facets']['desiredState']['execution']:
                from partition import replay
                replay(directory,admission['prismModel'],model)
                if 'residues' in model['facets']['desiredState']['execution']:
                    from settlement import verify as placements
                    origin = admission['prismModel']['facets']['desiredState']['execution']['memory']['ram']
                    frames = placements(directory, origin)
                    print('Reconciled', sum(map(len,frames.values())), 'simultaneous heap, slot and boot charges')
            observations='observations' in admission['prismModel']['facets']['desiredState']['execution']
            validate(processor,key,observations)
            if live or (directory/'control.json').exists():
                from control import replay as replay_control
                control=json.loads((directory/'control.json').read_bytes())
                replay_control(control,processor,execution)
            if not live and (directory/'compiler-inputs.json').exists():
                check_inputs(directory,json.loads((directory/'compiler-inputs.json').read_bytes()),[])
            if live or (directory/'indirect.json').exists():
                from indirect import replay as replay_indirect
                replay_indirect(directory,json.loads((directory/'indirect.json').read_bytes()),
                                execution,live=live)
            if model['facets']['desiredState']['execution'].get('runtime',{}).get('lexical',{}).get('delivery'):
                from delivery import challenge as challenge_delivery
                challenge_delivery(directory)
            if 'grants' in model['facets']['desiredState']['execution'].get('equivalence',{}).get('substitutions',{}):
                if 'observation' in model['facets']['desiredState']['execution']['equivalence']['substitutions']:
                    trial = json.loads((directory/'observation.json').read_bytes())
                    if (directory/'replication').is_dir():
                        for order in ('control-first','candidate-first'):
                            subprocess.run([sys.executable,'-B',base/'tests/targets.py',directory,
                                            '--replay',directory/'replication'/order],cwd=base,check=True)
                    if live and linked:
                        repeated = json.loads(subprocess.check_output(['bash','tests/observation.sh'],cwd=base))
                        if repeated != trial:
                            raise ValueError('different observation differential')
                if 'persistence' in model['facets']['desiredState']['execution']['equivalence']['substitutions']:
                    from publication_device import verify as verify_device
                    report = json.loads((directory/'device.json').read_bytes())
                    trial = json.loads((directory/'publication.json').read_bytes())
                    if report['sector'] != trial['widths'][0]:
                        raise ValueError('publication service and device disagree on granularity')
                    print('Verified checkpoint write sequence',
                          verify_device(report,(directory/'save.log').read_text()))
                    if live and linked:
                        repeated = json.loads(subprocess.check_output(['bash','tests/publication.sh'],cwd=base))
                        if repeated != trial:
                            raise ValueError('different publication differential')
                from grant_receipt import verify as verify_refusal, report as admission_report
                if (directory/'admission.md').read_bytes() != admission_report(directory, recorded=True).encode():
                    raise ValueError('admission measurements differ from physical traces')
                from grant_isa import verify as verify_arithmetic
                print('Verified unsigned grant quotient', verify_arithmetic(directory, live and linked))
                print('Verified physical refusal and recovery', verify_refusal(directory))
                from extent_replay import evidence as custody
                report = custody(directory, live and linked)
                print('Reconciled',report['split']['requests'],'allocator grants and',
                      sum(report['split']['leases'].values()),'scoped leases')
                if live and linked and (directory/'profiles.json').read_bytes() != (base/'.local/system/profiles.json').read_bytes():
                    raise ValueError('unbound live workspace profiles')
            if observations:
                physical(directory,processor)
                subprocess.run(['node',base/'tests/observations.mjs',directory,'--input'],
                               input=source,cwd=base,check=True)
            check((directory/'stream/candidate.log').read_text(),(processor['bank'],processor['stack']))
            if live:
                subprocess.run([sys.executable,'-B',base/'tests/registers.py',directory],cwd=base,check=True)
            else:
                from registers import compare as compare_registers
                compare_registers(directory,json.loads((directory/'registers.json').read_bytes()))
        if live or (directory/'instructions.json').exists():
            evidence = json.loads((directory/'instructions.json').read_bytes())
            if evidence['firmware']!=key or evidence['decoder']!=run['decoder']:
                raise ValueError('worker audit refers to another image')
        if key in by_image:
            raise ValueError('ambiguous comparison')
        by_image[key] = run
        folders[key] = directory
    from transfer import provenance
    for directory in folders.values():
        if (directory/'transfer.json').exists():
            provenance(directory, folders)
    entry = json.loads((head/'result.json').read_bytes())['candidate']['firmware']
    visited = []
    while entry in by_image:
        if entry in visited:
            raise ValueError('cyclic comparisons')
        visited.append(entry)
        run = by_image[entry]
        entry = run['previous']['firmware']
        if entry in by_image:
            compare_control(run, by_image[entry])
            compare_instructions(folders[visited[-1]], folders[entry])
            verify_recording_transition(folders[visited[-1]], folders[entry])
            verify_order_transition(folders[visited[-1]], folders[entry])
            verify_extraction(folders[visited[-1]], folders[entry])
            verify_branch_transition(folders[visited[-1]], folders[entry])
            verify_frontier_transition(folders[visited[-1]], folders[entry])
            verify_domain_transition(folders[visited[-1]], folders[entry])
            if folders[visited[-1]] in projected and run['platform']!=by_image[entry]['platform']:
                verify_boot_transition(folders[visited[-1]],folders[entry])
            verify_frames(folders[visited[-1]], folders[entry], folders[visited[-1]] == head, ordered)
    if len(visited) != len(by_image):
        raise ValueError('disconnected comparisons')
    print('Reconciled',accounted,'request traces against physical fills and logical demand')
    print('Replayed',len(visited),'firmware comparisons through',head.name)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--linked', action='store_true')
    mode.add_argument('--programs', action='store_true')
    args = parser.parse_args()
    if args.programs:
        subprocess.run(['node',base/'tests/planning.mjs',current()/'planning.json','--structural'],cwd=base,check=True)
        result = subprocess.check_output(['node',base/'tests/frames.mjs'],cwd=base)
        if result != (current()/'programs.json').read_bytes():
            raise ValueError('different workload programs')
    else:
        verify(args.linked)

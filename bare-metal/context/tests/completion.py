"""Whole-runtime obligation difference. An incomplete inventory is never a certificate."""
import argparse
import ast
import os
from contextlib import nullcontext
from tempfile import TemporaryDirectory
from collections import Counter, defaultdict
from hashlib import sha256
import json
from pathlib import Path
import struct
import subprocess
import sys

from control import WORD, evidence, intervals, recover, transfer
from instructions import decode, output
from placement import symbol
from processor import PROFILE, inspect
from families import Families, address, audit_control, control_family, system_family, bounds_family, lifecycle_family, check_encoding
from integer import precision
from effects import Effects, substrate, mapped_family, ownership_family
from objects import realize
from authority import callee_family
import finite_machine
import register_laws
import trace_program
from demand import project as byte_demand, cover_family, constraints, placement_dependencies
from retirement import WORDS,project,external_family
from transfer_law import Machine, relationships, relative_family, separated_family, destination_family, calls_family

BASE = Path(__file__).resolve().parents[1]


def require(predicate, reason):
    if not predicate:
        raise ValueError(reason)


def load(path):
    return json.loads(path.read_bytes())


def digest(value):
    return sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def difference(required, witnessed):
    """Linear obligations. Equal values at different ports remain separate."""
    missing = {}
    for occurrence, contract in required.items():
        if occurrence not in witnessed:
            missing[occurrence] = contract
        else:
            require(contract == witnessed[occurrence], ('incompatible witness', occurrence))
    extra = set(witnessed)-set(required)
    require(not extra, ('unrequested effects', sorted(extra)))
    return missing


def insert(table, key, value):
    require(key not in table, ('ambiguous ownership',key))
    table[key] = value


def requirements():
    # Inventory every physical source before counting any implementation claim.
    subprocess.run([sys.executable,'-B','tests/boundary.py'],cwd=BASE,check=True,stdout=sys.stderr)
    source = json.loads(subprocess.check_output(['node','tests/obligations.mjs'],cwd=BASE))
    forms = source['terms']
    models = source['documents']
    visited = set()

    def expand(key):
        kind, fields = forms[key]
        visited.add(key)
        if kind == 'literal':
            return fields
        if kind == 'sequence':
            return [expand(child) for child in fields]
        require(kind == 'record','unsupported term')
        result = {}
        for key, child in fields:
            insert(result, key, expand(child))
        return result

    required = {}
    for name, model in models.items():
        raw = load(BASE/name)['admission']['prismModel']
        facets = expand(model['facets'])
        require(facets == raw['facets'],('lost operand or coordinate',name))
        fields = facets['desiredState']['execution']
        require(set(fields)==set(model['families']),('incomplete execution domain',name))
        for port, identity in model['families'].items():
            require(expand(identity)==fields[port], ('wrong family',name,port))
            insert(required, name+'/'+port, identity)
    require(visited==set(forms),'unreachable definition')
    return source, required


def functions(image, spans):
    # Independently compare all function symbols with the ELF reader. Aliases
    # are one interval, never additional capacity or duplicate operations.
    aliases = defaultdict(set)
    for line in output('nm','--defined-only','-SC',image).splitlines():
        row = line.split(maxsplit=3)
        if len(row)==4 and row[2] in ('t','T','w','W'):
            start, length = (int(x,16) for x in row[:2])
            if length:
                aliases[start,start+length].add(row[3])
    require(set(aliases)==set(spans),'unowned function')
    return aliases


def executable(image, text, data):
    # Never silently exclude an extra executable mapping, executable BSS,
    # writable executable pages, or an executable segment outside .text.
    loads = [s.split() for s in output('readelf','-lW',image).splitlines()
             if s.lstrip().startswith('LOAD ')]
    segments = [(int(r[1],16),int(r[2],16),int(r[4],16),int(r[5],16),''.join(r[6:-1]))
                for r in loads if 'E' in ''.join(r[6:-1])]
    require(segments == [(text[4],text[3],text[5],text[5],'RE')],'executable mapping mismatch')
    mappings=[]
    end=0
    for row in loads:
        offset,va,pa,size,extent=(int(x,16) for x in row[1:6])
        flags=''.join(row[6:-1])
        require(va==pa and end<=va and size<=extent and offset+size<=len(data),
                'overlapping or unbacked physical mapping')
        end=va+extent
        mappings.append([va,extent,flags,size,sha256(data[offset:offset+size]).hexdigest()])
    return mappings


def linked(image, archive, listing=None, *, auxiliary=False, effects=None):
    data = image.read_bytes()
    checked, origin, funcs, text, outside, _, _ = inspect(data,symbol(image))
    mappings=executable(image,text,data)
    graph = evidence(data,text,funcs,checked,PROFILE)
    processor = dict(firmware=sha256(data).hexdigest(),processor=checked,origin=origin,outside=outside)
    from control import closed_calls
    spans, transfers, launches, report = recover(graph,processor,PROFILE)
    barriers=set()
    for first,last in spans:
        offset=text[4]+first-text[3]
        for i,(word,) in enumerate(struct.iter_unpack('<I',data[offset:offset+last-first])):
            if word >> 24 in (0xd4,0xd5):
                barriers.add(first+i*WORD)
    sinks=closed_calls(transfers,barriers)
    require(intervals(data,text,checked['functions'],checked['literalBytes']) == spans,'span disagreement')
    aliases = functions(image,spans)
    entry = {v['address']:k for k,v in checked['functions'].items()}
    regions = []
    registers = []
    instructions = []
    machine=Machine()
    execution=Effects(machine.profile,processor['firmware'],effects)
    sections={}
    origin_record=realize(archive,data,mappings,PROFILE,auxiliary,sections)
    owners={pc:owner for pc,_,_,owner in origin_record['regions']}
    if effects:
        execution.layout(data,text,spans,machine)
    with decode() as disassemble:
        for start,stop in spans:
            offset = text[4]+start-text[3]
            code = data[offset:offset+stop-start]
            # Independent paths. The object projection supplies emission operands.
            # The reference ELF supplies the transfer and control evidence.
            owner=owners[start]
            recipe=sections[owner][start-owner:stop-owner]
            require(len(recipe)==len(code),'incomplete object contribution')
            instructions.append(code.hex())
            ops = Counter()
            operands = {}
            dynamic,returns,system,accesses = [],[],[],[]
            for i, ((word,), operation) in enumerate(zip(struct.iter_unpack('<I',code),
                                                        disassemble(recipe,start),strict=True)):
                pc = start+i*WORD
                if effects:execution.recipe[pc]=struct.unpack_from('<I',recipe,i*WORD)[0]
                check_encoding(word,operation)
                actual = transfer(pc,word,operation)
                require(actual == transfers.get(pc),('unexplained transfer',pc))
                if actual and actual[0] in ('br','blr','ret'):
                    operands[pc]=operation
                if actual and actual[0] in ('br','blr'):
                    dynamic.append(i)
                if actual and actual[0]=='ret':
                    returns.append([i,operation])
                # Same exception and system classes as processor.inventory.
                # Keep the complete operand encoding even for ordinary hints.
                if word >> 24 in (0xd4,0xd5):
                    system.append([i,word,operation])
                # A64 top-level Load/Store encoding group x1x0 at bits
                # 28:25 includes pairs, literals, exclusives and SIMD. A
                # prefetch also requires justification. Never infer a safe
                # address or a lawful device access from the mnemonic.
                if word & 0x0a000000 == 0x08000000:
                    accesses.append([i,word])
                ops[operation.split()[0]] += 1
                if listing:
                    print(json.dumps([processor['firmware'],pc,word,operation,actual,start]),file=listing)
            require(sum(ops.values())*WORD==stop-start,'unexplained instruction')
            if start in entry:
                require(checked['functions'][entry[start]]['sha256']==sha256(code).hexdigest(),
                        'different entry code')
            execution.begin()
            continuity=machine.solve(code,start,transfers,operands,sinks,execution.observe)
            regions.append(dict(demand=byte_demand(continuity),retirements=project(system,continuity),effects=execution.end(),continuity=continuity,start=start,words=sum(ops.values()),names=sorted(aliases[start,stop]),
                                code=sha256(code).hexdigest(),entry=entry.get(start),
                                registerTransfers=dynamic,returns=returns,system=system,accesses=accesses,operations=dict(sorted(ops.items()))))
            if register_laws.candidate(regions[-1]):
                registers.append(register_laws.capture(machine,regions[-1],code,transfers,operands,execution.terms))
    require(sum(r['words'] for r in regions) == report['words'],'missing executable words')
    plans=constraints(regions,transfers,machine.profile['ports'])
    for r in regions:
        r['placement']=plans[r['start']]
    binary=dict(**({'evidence':[graph,processor]} if auxiliary else {}),
                finite=finite_machine.extract(image,data,machine,'prism_transition',execution.terms),
                realization=origin_record,transformations=execution.finish(regions),
                machine=machine.profile,image=processor['firmware'],control=digest(graph),mappings=mappings,launches=[list(pair) for pair in sorted(launches.items())],
                regions=regions,registers=registers,text=instructions)
    # Construction and independent replay both require all the selected
    # updates to close. Never replace a failed certificate with OPEN.
    binary['updates']=sorted(register_laws.validate(binary,transfers,sinks))
    # No installed constructor product may bypass the finite-domain proof.
    # Independently recover the ordered alphabets from the admitted UML.
    uml=load(BASE/'system/board.json')['admission']['prismModel']['facets']['uml']
    edges={}
    for edge in uml['transitions']:
        insert(edges,(edge['from'],edge['event']),edge['to'])
    events=list(dict.fromkeys(event for _,event in edges))
    steps=[(s,e,edges.get((s,e))) for s in uml['states'] for e in events]
    shape,extent,values=finite_machine.domain(dict(steps=steps))
    leaf=binary['finite']
    _,sites=finite_machine.projection(binary,transfers,'prism_transition')
    finite_machine.validate(leaf,machine.profile,shape,extent,values)
    frame,uses=finite_machine.closed_effects(leaf,shape,extent)
    owner,=[r for r in regions if r['start']==leaf['entry']]
    require(frame==owner['continuity'] and uses==owner['effects']['uses'],'unproved linked frame')
    binary['trace']=trace_program.certify(binary,transfers,shape,extent,sites,reuse=True)
    return binary

def host(directory):
    """Every packed launcher block, including nested cleanup and error paths."""
    from launcher import modules
    packaged = load(directory/'launcher.json')['members']
    required = {k:v['sha256'] for k,v in packaged.items() if k.endswith('.py')}
    actual = modules()
    require(not difference(required, {k:sha256(v).hexdigest() for k,v in actual.items()}),
            'incomplete host package')
    result = {}
    for name, data in actual.items():
        tree = ast.parse(data)
        blocks = {}
        for node in ast.walk(tree):
            if isinstance(node, (ast.FunctionDef,ast.AsyncFunctionDef,ast.ClassDef,ast.Lambda)):
                key = f'{node.lineno}.{node.col_offset}.{getattr(node,"name","lambda")}'
                insert(blocks,key,node.end_lineno)
        result[name] = dict(code=required[name], definitions=blocks,
                            module=tree.body[-1].end_lineno if tree.body else 0)
    return result


def images(directory, image, listing, effects):
    from import_sail import verify
    verify()
    from programs import build
    with TemporaryDirectory() as tmp:
        archive=Path(tmp)/'objects.tar'
        subprocess.run(['bash','tests/rebuild.sh','--link',archive],check=True,stdout=sys.stderr)
        by_program={'provider':linked(image,archive,listing,effects=effects)}

    def visit(key,path,archive):
        binary = linked(path,archive,listing,auxiliary=True,effects=effects)
        insert(by_program,key,binary)

    require(build(directory,visit=visit)==load(directory/'program-images.json'),
            'unreproduced observation image')
    return by_program


def account(directory, binaries, forms, fields, agenda=None, dependencies=None):
    """A certificate discharges exactly the relation its verifier establishes.
    Neither source ownership nor a byte digest proves a numerical law."""
    by_program = load(directory/'program-images.json')
    target = load(directory/'result.json')
    models = forms['documents']
    programs = load(directory/'programs.json')
    require(target['decoder']==models['system/decoder.json']['modelKappa'] and
            target['platform']==programs['platform']==models['system/board.json']['modelKappa'],
            'physical run outside enrolled models')
    expected = {'provider':target['candidate']['firmware']}
    for p in programs['results']:
        require(any(p['model']==v['modelKappa'] for v in models.values()),'unadmitted program')
        insert(expected,p['program'],by_program[p['program']]['sha256'])
    require(not difference(expected,{k:v['image'] for k,v in binaries.items()}),'missing image')
    control = load(directory/'control.json')
    proc = load(directory/'processor.json')
    # A relation is a linear occurrence, never just membership of a set.
    required = {}
    verified = {}

    def need(kind,key,claim):
        insert(required,(kind,key),claim)

    def prove(kind,key,claim):
        insert(verified,(kind,key),claim)

    laws = Families(need,prove)
    controls = {}
    updates = {}
    traces = {}
    settlements = {}
    protections={}
    arithmetic = load(BASE/'system/decoder.json')['admission']['prismModel']['facets']['desiredState']['execution']
    carriers = load(directory/'carriers.json')
    reconstructed = precision(arithmetic,carriers)
    for tag, carrier in carriers.items():
        plan=carrier['plan']
        need('absolute contribution bound',tag,plan['graph'])
        laws.instance('signed prefix safety',tag,plan,reconstructed[tag],plan,
                      [('absolute contribution bound',tag)])

    owners=finite_machine.coverage(models,programs,target['decoder'],
        lambda name:load(BASE/name)['admission']['prismModel']['facets']['desiredState']['execution'])
    require(len({doc['transition'] for doc in models.values()})==1,'incompatible finite programs')
    relations={name:finite_machine.domain(doc) for name,doc in models.items()}
    basis=next(iter(relations.values()))
    require(all(item==basis for item in relations.values()),'unverified coordinate sharing')
    # Facet subtrees share identity, while occurrences keep ordered ports.
    # Data definitions are origin obligations, not extra runtime operations.
    for name,doc in models.items():
        for facet,term in forms['terms'][doc['facets']][1]:
            need('facet realization',(name,facet),term)
    for name,term in fields.items():
        need('semantic refinement',name,term)
    for name,doc in models.items():
        uml=load(BASE/name)['admission']['prismModel']['facets']['uml']
        declared={}
        for edge in uml['transitions']:
            require(set(edge)=={'from','event','to'},'unmodeled lifecycle clause')
            insert(declared,(edge['from'],edge['event']),edge['to'])
        events=list(dict.fromkeys(edge['event'] for edge in uml['transitions']))
        domain=[(s,e) for s in uml['states'] for e in events]
        require(domain == [(s,e) for s,e,_ in doc['steps']], 'incomplete or reordered surface')
        for state,event in domain:
            result=declared.get((state,event))
            laws.instance('lifecycle',(name,state,event),result,doc['steps'],[state,event])
            # A function calculation is only one premise of a physical
            # transition. Keep application, entry and storage guards live.
            premises=[('lifecycle',(name,state,event))]
            for owner in owners[name]:
                entry=binaries[owner]['finite']['entry']
                premises.extend([('finite image',owner),('transition application',owner),
                                 ('entry and exception authority',owner),
                                 ('instruction refinement',(owner,entry)),('memory authority',(owner,entry))])
            laws.instance('physical transition',(name,state,event),result,doc['steps'],(state,event),premises)
    from launcher import unique,replay
    from directory import reconcile as check_directory
    issued=json.loads((directory/'launcher.json').read_bytes(),object_pairs_hook=unique)
    package=replay(issued,directory)
    quotient=load(directory/'directory.json')
    require(quotient['image']==package['members']['firmware']['sha256']==binaries['provider']['image'],
            'different execution authorities')
    check_directory(quotient,load(directory/'readiness.json'),load(directory/'footprint.json'))
    def operand_family(key):
        require(key==package['key'],'different package authority')
        return package['members'].__getitem__

    for name,member in issued['members'].items():
        laws.instance('packaged operand',name,member,package['key'],name)
    for name,member in host(directory).items():
        for key,line in dict(module=member['module'],**member['definitions']).items():
            need('launcher effects',name+'/'+key,[member['code'],line])
    from compiler_inputs import inventory,check
    declared,generated,sdk=inventory(directory)
    inputs=load(directory/'compiler-inputs.json')
    check(directory,inputs,())
    for target,paths in inputs['inputs'].items():
        for path in paths:
            need('compiler origin',(target,path),path)
            if path in declared | generated | sdk.keys():
                prove('compiler origin',(target,path),path)
    for owner,obligation in load(BASE/'checks/boundary.json').items():
        for path in obligation['sources']:
            need('source derivation',path,owner)
    for path in generated | sdk.keys() | {'Cargo.toml','Cargo.lock'}:
        need('source derivation',path,'projected' if path in generated else 'external')
    for program,binary in sorted(binaries.items()):
        if program=='provider':
            graph, receipt = control, proc
        else:
            graph, receipt = binary['evidence']
            captured = by_program[program]['processor']
            require(receipt['outside']==captured['outside'] and
                    {name:r['sha256'] for name,r in receipt['processor']['functions'].items()}
                    ==captured['functions'],'auxiliary processor mismatch')
        frame,transfers,sinks=audit_control(binary,graph,receipt)
        certificates=register_laws.validate(binary,transfers,sinks)
        require(sorted(certificates)==binary['updates'],'changed register proof domain')
        shape=proc if program=='provider' else by_program[program]
        binding=substrate(program,binary,PROFILE,(shape['bank'],shape['stack']),laws)
        record=binary['finite']
        entry=record['entry']
        segments,sites=finite_machine.projection(binary,transfers,'prism_transition')
        laws.instance('finite image',program,basis[2],basis,[record,binary['machine']],
                      [('physical ownership',(program,entry)),
                       *(('mapped realization',(program,base)) for base in segments)])
        report=trace_program.certify(binary,transfers,*basis[:2],sites,reuse=False)
        require(report==binary['trace'],'different instruction or caller evidence')
        applications={pc:(law,witness,frame) for pc,law,witness,frame in report['applications']}
        roles=sorted((name,models[name]['transition']) for name in models if program in owners[name])
        trace_program.transition(laws,need,program,binary,binding,sites,roles,report)
        ordinary=(('entry and exception authority',program),)
        plans=constraints(binary['regions'],transfers,binary['machine']['ports'])
        for r in binary['regions']:
            require(r['placement']==plans[r['start']],'changed invocation constraints')
        protections[program]=dict(relationships(program,binary,transfers,sinks,laws,need,binding))
        require(controls.setdefault(binary['control'],frame)==frame,'inconsistent control context')
        entries=receipt['processor']['functions']
        end_entry=max(r['address']+r['instructions']*WORD for r in entries.values())
        pool=(end_entry+7)&~7
        if pool!=end_entry:
            need('executable padding',(program,end_entry),pool)
        need('literal exclusion',(program,pool),[receipt['processor']['literalBytes'],
                                                receipt['processor']['literalSha256']])
        prior = 0
        by_entry = {}
        for r in binary['regions']:
            start = r['start']
            key = (program,start)
            require(start>=prior and start%WORD==0 and r['words']>0 and r['names'],'ambiguous text')
            require(sum(r['operations'].values())==r['words'],'incomplete instruction inventory')
            prior = start+r['words']*WORD
            require(not r['operations'].get('udf'),'undefined operation in linked inventory')
            premises = [('return target',(program,start+i*WORD)) for i,_ in r['returns']]
            premises += [('indirect targets',(program,start+i*WORD)) for i in r['registerTransfers']]
            premises += [('exception or system effect',(program,start+i*WORD)) for i,_,_ in r['system']]
            laws.instance('control and exception sites',key,prior,binary['control'],
                          [start,binary['image']],premises,under=ordinary)
            effect=[binding,r['code'],r['effects'],address(r['continuity'])]
            if start==entry:
                laws.instance('instruction refinement',key,effect,basis,[binding,record,r['effects']],
                              [('finite image',program),('physical ownership',key)])
            elif start in certificates:
                kernel,steps,*witness=certificates[start]
                # Share the ordered rule sequence, keeping every machine,
                # effect and operand assignment in its local environment.
                definition={'updates':[label for label,_ in steps]}
                env=[key,binding,kernel,steps]
                insert(updates,key,(address(env),[binding,*witness]))
                laws.instance('instruction refinement',key,effect,definition,env,
                              [('physical ownership',key)])
            elif start in applications:
                law,witness,_=applications[start]
                env=[key,binding,witness]
                insert(traces,key,(law,address(env),effect))
                laws.instance('instruction refinement',key,effect,dict(trace=law),env,
                              [('physical ownership',key)])
            else:
                laws.instance('instruction refinement',key,effect,None,None)
            settlement=[effect,r['retirements'],r['demand'],r['placement']]
            if start in applications and trace_program.settle(r,applications[start][2]):
                law,witness,frame=applications[start]
                env=[key,binding,witness,frame]
                insert(settlements,key,(law,address(env),settlement))
                laws.instance('resource and settlement',key,settlement,dict(trace=law),env,
                              [('physical ownership',key),('instruction refinement',key)])
            else:
                need('resource and settlement',key,settlement)
            prior_access=-1
            for i,word in r['accesses']:
                require(prior_access < i < r['words'] and type(word) is int
                        and 0 <= word < 1 << (8*WORD) and word & 0x0a000000 == 0x08000000,
                        'invalid access interval or encoding')
                prior_access=i
            # The entire control frontier includes arbitrary RET registers
            # and exception/system edges. Derive once for all consumers.
            demand_guards=[('physical ownership',key),('control and exception sites',key)]
            if r['continuity']['calls']:
                demand_guards.append(('call continuation',key))
            laws.instance('access demand',key,r['demand'],binary['machine']['ports'],r,demand_guards,
                          under=(*ordinary,('instruction refinement',key)))
            if r['accesses'] or {'LOAD','STORE'} & r['effects']['uses'].keys() or r['placement']['opaque']:
                claim=[effect,r['accesses'],r['demand'],r['placement']]
                if start==entry:
                    trace_program.stable_read(laws,need,key,claim,report)
                else:
                    need('memory authority',key,claim)
            if r['entry'] is not None:
                insert(by_entry,r['entry'],r['code'])
            for index,operation in r['returns']:
                require(0<=index<r['words'],'return outside owner')
            for index,word,operation in r['system']:
                require(0<=index<r['words'],'system effect outside owner')
                pc=start+index*WORD
                laws.instance('exception or system effect',(program,pc),[word,operation,WORDS.get(word)],
                              word,[start,prior,pc,word,operation],under=ordinary)
            require(r['operations'].get('ret',0)==len(r['returns']) and
                    sum(r['operations'].get(op,0) for op in ('br','blr'))==len(r['registerTransfers']),
                    'unreported register transfer')
            for index in r['registerTransfers']:
                require(0<=index<r['words'],'transfer outside owner')
                need('indirect targets',(program,start+index*WORD),r['code'])
        ((first,length),) = [(a,n) for a,n,f,*_ in binary['mappings'] if 'E' in f]
        require(binary['regions'][0]['start']==first and prior==first+length,'executable endpoints')
        entries={k:r['sha256'] for k,r in receipt['processor']['functions'].items()}
        require(not difference(entries,by_entry),'missing entry realization')
    def trace_rule(table,definition):
        def apply(env):
            law,origin,witness=table[env[0]]
            require(definition==dict(trace=law) and origin==address(env),'foreign trace occurrence')
            return witness
        return apply
    def refinement(definition):
        if not isinstance(definition,dict):
            return finite_machine.refinement_family(definition)
        if 'trace' in definition:return trace_rule(traces,definition)
        def apply(env):
            key,_,_,steps=env
            origin,witness=updates[key]
            require(address(env)==origin and definition=={'updates':[k for k,_ in steps]},
                    'foreign register application')
            return witness
        return apply
    schemas,joins=laws.resolve({
        'packaged operand':operand_family,
        'physical ownership':ownership_family,
        'mapped realization':mapped_family,
        'control and exception sites':lambda identity:control_family(controls[identity]),
        'exception or system effect':system_family,
        'external frame effect':external_family,
        'signed prefix safety':bounds_family,
        'lifecycle':lifecycle_family,
        'finite image':finite_machine.relation_family,
        'instruction refinement':refinement,
        'resource and settlement':lambda definition:trace_rule(settlements,definition),
        'memory authority':trace_program.read_family,
        'transition application':trace_program.application_family,
        'physical transition':lifecycle_family,
        'call continuation':calls_family,
        'callee frame':callee_family,
        'access demand':cover_family,
        'relative return':relative_family,
        'stack separation':separated_family,
        'return target':destination_family,
    },required,verified)
    # Keep occurrence-level joins in the receipt. Lift only their incidence
    # for Console, never their verdicts. A cycle of kinds is not necessarily
    # a cycle of occurrences.
    dependencies_by_kind={kind:set() for kind in schemas}
    for (kind,_),premises in joins.items():
        dependencies_by_kind[kind].update(parent for parent,_ in premises)
    for (kind,_),guards in laws.assumptions.items():
        dependencies_by_kind[kind].update(parent for parent,_ in guards)
    incidence={kind:sorted(inputs) for kind,inputs in dependencies_by_kind.items()}
    gaps=difference(required,verified)
    totals=Counter(k for k,_ in required)
    open_counts=Counter(k for k,_ in gaps)
    counts={kind:dict(required=n,established=n-open_counts[kind],open=open_counts[kind])
            for kind,n in sorted(totals.items())}
    missing=defaultdict(list)
    for (kind,key),claim in sorted(gaps.items()):
        missing[kind].append(key)
        if agenda is not None:
            agenda.setdefault(kind,[]).append([key,claim])
    if dependencies is not None:
        dependencies.extend([target,[p for p in premises if p in gaps]]
                            for target,premises in joins.items() if target in gaps and premises)
    # Commit all obligation identities, including their values, so the
    # same totals cannot conceal a change of membership, order or law.
    def seal(relation):
        return digest(sorted(relation.items()))
    return dict(scope=forms['scope'],resolution=laws.program,package=package,directory=quotient,required=seal(required),verified=seal(verified),missing=seal(gaps),
                terms=len(forms['terms']),models=len(models),
                lifecycle=sum(m['lifecycle'] for m in models.values()),
                images=len(binaries),words=sum(r['words'] for b in binaries.values() for r in b['regions']),
                counts=counts,schemas=schemas,incidence=incidence,protection=protections,complete=not gaps),dict(missing)


def main():
    os.chdir(BASE)
    from series import current
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path,nargs='?')
    parser.add_argument('--image',type=Path,help='rebuild every auxiliary image and check this linked provider')
    parser.add_argument('--launcher',type=Path,help='reopen this exact released executable and volume')
    parser.add_argument('--capture',action='store_true')
    parser.add_argument('--words',type=Path,help='write every decoded PC, word, instruction and control target')
    parser.add_argument('--effects',type=Path,help='export every typed transformation and ordered operand binding')
    parser.add_argument('--missing',type=Path,help='expand every outstanding relation with its coordinate')
    parser.add_argument('--agenda',type=Path,help='group residual environments and conclusions by required law')
    parser.add_argument('--complete',action='store_true',help='require an empty executable difference')
    args=parser.parse_args()
    directory=args.directory or current()
    dest=directory/'completion.json'
    require(not (args.words or args.effects or args.capture) or args.image,'linked executable required')
    require(not (args.complete and args.capture),'a completion verdict needs independent receipts')
    if args.capture or args.complete:
        require(args.launcher and args.image,'physical launcher and image required')
    if args.launcher:
        from launcher import record
        require(record(args.launcher)==load(directory/'launcher.json'),'different physical launcher')
    if args.image:
        from directory import linked
        require(linked(args.image)==load(directory/'directory.json'),'different linked directory')
    inventory,fields=requirements()
    if args.image:
        with TemporaryDirectory() as tmp:
            path=args.effects
            if args.complete and not path:
                path=Path(tmp)/'bindings.ndjson'
            with args.words.open('x') if args.words else nullcontext() as listing:
                with path.open('x') if path else nullcontext() as stream:
                    programs=images(directory,args.image,listing,stream)
            if args.complete:
                subprocess.run(['node','tests/replay-effects.mjs',dest,path],check=True)
                subprocess.run([sys.executable,'-B','tests/test_emission.py',dest,path],check=True)
    else:
        programs=load(dest)['programs']
    agenda,dependencies={},[]
    summary,missing=account(directory,programs,inventory,fields,agenda,dependencies)
    record=dict(summary=summary,programs=programs)
    if args.capture:
        with dest.open('x') as f:
            json.dump(record,f,separators=(',',':'),sort_keys=True)
            f.write('\n')
    else:
        require(record==load(dest),'changed completion inventory')
    if args.missing:
        with args.missing.open('x') as f:
            json.dump(missing,f,sort_keys=True)
            f.write('\n')
    if args.agenda:
        with args.agenda.open('x') as f:
            json.dump(dict(scope=summary['scope'],missing=summary['missing'],laws=agenda,blocked=dependencies,
                           placements=placement_dependencies(programs,((k,c) for k,keys in missing.items() for c in keys))),
                      f,sort_keys=True)
            f.write('\n')
    print(json.dumps({k:v for k,v in summary.items() if k not in ('schemas','package','directory')},indent=2))
    if args.complete:
        require(args.image,'a completion claim requires independent linked replay')
        if missing:
            parser.exit(1, 'Incomplete runtime. Use --missing FILE to inspect the difference.\n')


if __name__=='__main__':
    main()

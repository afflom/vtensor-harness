"""Counterexamples to completion by counting, hashing or ownership alone."""
from copy import deepcopy
from control import WORD
from pathlib import Path
import sys
from completion import account, difference, insert, load, requirements, require, digest
from families import Families, OPEN, system_family, bounds_family, lifecycle_family, check_encoding


def challenge(folder):
    from obligation_report import render,changes
    proof = load(folder/'completion.json')
    require(render(folder)==(folder/'obligations.md').read_text(),'stale obligation report')
    forms, required = requirements()
    images = proof['programs']
    from test_finite import challenge as finite_challenge
    finite_challenge(images,forms['documents'])
    agenda={}
    summary, missing = account(folder,images,forms,required,agenda)
    require(digest(sorted(((kind,key),value) for kind,rows in agenda.items()
                          for key,value in rows)) == summary['missing'], 'lossy rule agenda')
    for (program,entry),claim in agenda.get('access demand',[]):
        expected=[('entry and exception authority',program),
                  ('instruction refinement',(program,entry))]
        require(list(claim['assuming'])==expected,'unconditional placement credit')
    require(not missing.get('finite image') and
            set(missing['transition application'])==set(images) and
            set(missing['physical transition'])=={(name,s,e) for name,m in forms['documents'].items()
                                                 for s,e,_ in m['steps']},
            'pure result used as evidence of caller authority')
    access=set(missing.get('access demand',[]))
    require(set(missing['control and exception sites'])<=access,'unguarded return or exception')
    for prog,claim in agenda['entry and exception authority']:
        resumption=claim[-1]
        require(resumption['restoreSPOnResumption']==images[prog]['machine']['ports'][0],
                'resumption lost its stack port')
        expected=sorted((r['start']+i*WORD,i in r['continuity']['excluded'])
                        for r in images[prog]['regions'] for i in r['continuity']['calls'])
        require(expected==[(row[0],row[-1]) for row in resumption['calls']],
                'unbound non-return assumption')
    owners={key for key,claim in agenda['memory authority']}
    proved={(program,r['start']) for program,image in images.items() for r in image['regions']}
    proved.difference_update(missing['instruction refinement'])
    finite={(p,image['finite']['entry']) for p,image in images.items()}
    transfers={(p,pc) for p,image in images.items() for pc in image['updates']}
    composed={(p,pc) for p,b in images.items() for pc,*_ in b['trace']['applications']}
    closed={(p,pc) for p,b in images.items() for pc,_,_,frame in b['trace']['applications'] if frame}
    continuity={(p,path['caller']['site']) for p,b in images.items() for path in b['trace']['paths']}
    require(continuity==set(missing['state continuity']) and
            finite==set(missing['finite backing lifetime']),'lost physical prerequisite')
    require(proved==finite|transfers|composed and finite<=owners and not transfers&owners and
            transfers.isdisjoint(finite),'incomplete refinement or unwarranted memory authority')
    domain={(p,r['start']) for p,b in images.items() for r in b['regions']}
    # A judgment may have both compiled applications and unproved leaves.
    # Derive the latter from physical occurrences, never by subtracting
    # the reported counts. Every such coordinate must still be in the gap.
    memory={(p,r['start']) for p,b in images.items() for r in b['regions']
            if r['accesses'] or r['placement']['opaque'] or
            any(r['effects']['uses'].get(op) for op in ('LOAD','STORE'))}
    leaves={'memory authority':memory-finite,'resource and settlement':domain-closed}
    require(leaves.keys()<=summary['schemas'].keys() and owners==memory,
            'incomplete physical authority domain')
    for kind, rows in summary['schemas'].items():
        counts=summary['counts'][kind]
        direct=leaves.get(kind,set())
        require(direct<=set(missing.get(kind,())) and
                sum(r[1] for r in rows)+len(direct)==counts['required'] and
                sum(r[2] for r in rows)==counts['established'],'partial family accounting')
    require(domain-closed==set(missing['resource and settlement']) and
            closed<=proved and not closed&owners,'settlement without a local frame')
    for program,image in images.items():
        for region in image['regions']:
            if region['placement']['opaque']:
                require((program,region['start']) in owners,'hidden memory effect')
    require(summary == proof['summary'], 'wrong obligation inventory')
    require(summary['complete'] == (not missing), 'vacuous closure')
    for kind, row in summary['counts'].items():
        require(row['required'] == row['established'] + row['open']
                and row['open']==len(missing.get(kind,[])), 'unexplained obligation')

    def rejects(call):
        try:
            call()
        except ValueError:
            return
        raise ValueError('unwitnessed change passed')

    first=dict(required=2,established=1,open=1)
    second=dict(required=2,established=2,open=0)
    require(dict(changes({'a':first,'b':second},{'a':second,'c':second}))==
            {'a':(0,1,-1),'b':(-2,-2,0),'c':(2,2,0)},'lost family difference')
    rejects(lambda:list(changes({}, {'a':dict(first,open=0)})))

    from partition import authorities
    # The same call is reached by success on the fall-through edge of
    # one affinity test and the taken edge of another. Neither path is
    # sufficient alone when both contribute to the shared suffix.
    owner=0
    code={4:['bl','#-4'],8:['cbnz','x0','#32'],12:['mov','x1','x2'],
          16:['bl','#48'],20:['bl','#-20'],24:['cbz','x0','#-12']}
    edges={8:{(4,False)},12:{(8,False),(24,True)},16:{(12,False)},24:{(20,False)}}
    def join(incoming=edges,instructions=code,roots={4,20}):
        return authorities(incoming,roots,instructions,owner,{16:64})
    require(join()=={16:([4,20],64)},'lost an alternative authority')
    rejects(lambda:join({**edges,24:{(20,False),(4,True)}}))
    rejects(lambda:join({**edges,12:edges[12]|{(12,True)}}))
    rejects(lambda:join(instructions={**code,24:['cbnz','x0','#-12']}))
    rejects(lambda:join(instructions={**code,4:['bl','#16']}))
    rejects(lambda:join(instructions={**code,12:['str','x0','[x2]']}))
    rejects(lambda:join(roots={4,12,20}))

    # Same dependencies and same arity, different position of the alias.
    offers = {('consumer',0): ['a','a','b']}
    rejects(lambda:difference(offers,{('consumer',0):['a','b','a']}))
    rejects(lambda:difference(offers,{('consumer',0):['a','b']}))
    rejects(lambda:difference(offers,{**offers,('consumer',1):['a']}))
    rejects(lambda:insert(dict(offers),('consumer',0),offers['consumer',0]))
    require(difference(offers,{})==offers and not difference(offers,offers),'missing or invented evidence')

    # One rule, two consumers, distinct context. Proving one use may not
    # authorize a sibling or discharge a different judgment at the same PC.
    needed, proved = {}, {}
    laws=Families(lambda k,c,v:insert(needed,(k,c),v),lambda k,c,v:insert(proved,(k,c),v))
    for pc in [0,4]:
        laws.instance('local',pc,None,'refusal',pc)
        laws.instance('owner',pc,None,'refusal',pc)
    laws.resolve({'local':lambda _:lambda env:None if env==0 else OPEN,
                  'owner':lambda _:lambda env:OPEN},needed,proved)
    rejects(lambda:check_encoding(0,'udf #0'))
    require(set(difference(needed,proved))=={('local',4),('owner',0),('owner',4)},'evidence escaped')
    def chain(edges):
        needed, proved = {}, {}
        group=Families(lambda k,c,v:insert(needed,(k,c),v),lambda k,c,v:insert(proved,(k,c),v))
        for key,uses in enumerate(edges):
            group.instance('law',key,key,'same',key,[('law',i) for i in uses])
        group.resolve({'law':lambda _:lambda key:key},needed,proved)
        return set(k for _,k in proved)
    require(chain([[1,1],[2],[],[4],[3]])=={0,1,2},'failed ordered join or cyclic proof')
    rejects(lambda:chain([[1]]))
    from families import Conditional
    def implication(authority):
        needs,closed={},{}
        group=Families(lambda k,c,v:insert(needs,(k,c),v),lambda k,c,v:insert(closed,(k,c),v))
        guard=('entry','a')
        other=('entry','b')
        if authority is not None:
            needs[guard]=True
        needs[other]=True
        if authority:
            closed[guard]=True
        group.instance('step',0,True,None,True,under=(guard,))
        for key,context in enumerate(((guard,),(),(other,)),start=1):
            group.instance('step',key,True,None,True,[('step',0)],under=context)
        _,joins=group.resolve({'step':lambda _:lambda x:x},needs,closed)
        require(closed['step',0]==closed['step',1]==dict(assuming=(guard,),consequence=True),
                'erased local premise')
        require(all(guard in joins['step',i] for i in (2,3)),'escaped premise')
        return [('step',i) in closed for i in (2,3)]
    rejects(lambda:implication(None))
    require(implication(False)==[False,False] and implication(True)==[True,True],
            'hypothetical proof used outside authority')
    def conditional(supplied):
        needed,proved={},{}
        group=Families(lambda k,c,v:insert(needed,(k,c),v),lambda k,c,v:insert(proved,(k,c),v))
        group.instance('frame',0,'kept',None,None)
        if supplied is not None:
            group.instance('exclusion',0,'guard',None,None)
        _,joins=group.resolve({'frame':lambda _:lambda env:Conditional('kept',(('exclusion',0),)),
                               'exclusion':lambda _:lambda env:'guard' if supplied else OPEN},needed,proved)
        require(joins['frame',0]==(('exclusion',0),),'lost guard')
        return ('frame',0) in proved
    rejects(lambda:conditional(None))
    require(not conditional(False) and conditional(True),'guard bypass')
    rejects(lambda:lifecycle_family([['x','y',None],['x','y','x']]))
    rejects(lambda:bounds_family(dict(graph=dict(shape=[None,1],maximum='128'),result='i8')))
    nop=0xd503201f
    barrier=0xd5033fdf
    law=system_family(nop)
    rejects(lambda:law((0,4,4,nop,'nop')))
    rejects(lambda:law((0,4,0,barrier,'nop')))
    retirement=system_family(barrier)((0,4,0,barrier,'isb'))
    require(retirement is not OPEN and retirement[2]['event']==['InstructionSynchronizationBarrier'],
            'barrier erased')
    trap=0xd503207f
    require(system_family(trap)((0,4,0,trap,'wfi')) is OPEN,'trap or suspension erased')

    def test(mutate):
        altered=deepcopy(images)
        mutate(altered)
        rejects(lambda:account(folder,altered,forms,required))

    from effects import substrate
    from processor import PROFILE
    class Record:
        def instance(self,*args):
            pass
    sample=images['provider']
    shape=sample['realization']
    def misplaced(change):
        altered=deepcopy(sample)
        change(altered['realization'])
        rejects(lambda:substrate('provider',altered,PROFILE,(shape['limit'],shape['stack']),Record()))
    misplaced(lambda evidence:evidence['regions'][0].__setitem__(1,0))
    misplaced(lambda evidence:evidence['regions'][0].__setitem__(2,'different'))
    misplaced(lambda evidence:evidence['sections'].pop())
    misplaced(lambda evidence:evidence['sections'].insert(0,evidence['sections'][0]))
    misplaced(lambda evidence:evidence['data'][0].__setitem__(0,shape['limit']))
    misplaced(lambda evidence:evidence['segments'][0].__setitem__(2,'RWE'))
    misplaced(lambda evidence:evidence.update(stack=0))
    def frames(table):
        return (r['continuity'] for r in table['provider']['regions'])
    def replay(table):
        return table['provider']['trace']
    test(lambda t:replay(t)['paths'][0]['sources'].clear())
    test(lambda t:replay(t)['paths'][0]['caller'].update(success=replay(t)['paths'][0]['caller']['refusal']))
    test(lambda t:replay(t)['paths'][0].update(guard=''))
    test(lambda t:replay(t)['reads'][3].__setitem__(2,'RW'))
    test(lambda t:replay(t)['applications'][0].__setitem__(3,['frame']))
    test(lambda t:replay(t)['residual']['regions'].pop())
    test(lambda t:replay(t)['schemas'].pop())
    test(lambda t:t['provider']['text'].reverse())
    test(lambda table:next(c['admitted'] for c in frames(table) if c['admitted']).pop())
    test(lambda table:next(r['retirements'] for r in table['provider']['regions']
                           if r['retirements']).pop())
    test(lambda table:next(row for r in table['provider']['regions']
                           for row in r['retirements'])[4].clear())
    test(lambda table:table.pop('provider'))
    test(lambda table:table['provider']['regions'].pop())
    test(lambda table:table['provider']['regions'].reverse())
    test(lambda table:table['provider']['regions'][0].update(words=0))
    test(lambda table:table['provider']['regions'][0].update(entry=None))
    test(lambda table:next(r for r in table['provider']['regions'] if r['registerTransfers'])
         ['registerTransfers'].pop())
    test(lambda table:table['provider'].update(control=''))
    test(lambda table:table['provider']['machine']['reference'].clear())
    test(lambda table:next(c for c in frames(table) if c['calls'])['calls'].pop())
    def examples(table):
        return table['provider']['regions']
    def projected(table):
        return next(r for r in examples(table) if r['start']==table['provider']['finite']['entry'])
    test(lambda t:projected(t)['effects']['uses'].update(steps=0))
    test(lambda t:projected(t)['continuity'].update(visited=0))
    test(lambda t:next(r['demand']['spans'] for r in examples(t) if r['demand']['spans']).pop())
    test(lambda t:next(r['demand']['operands'] for r in examples(t) if r['demand']['operands']).pop())
    test(lambda t:next(c['addresses'] for c in frames(t) if c['addresses']).pop())
    test(lambda t:next(r['continuity']['outgoing'] for r in examples(t) if r['continuity']['outgoing']).pop())
    test(lambda t:next(r['placement'] for r in examples(t) if r['placement']['closure']).update(closure=None))
    test(lambda t:next(r['placement'] for r in examples(t) if r['placement']['unresolved']).update(unresolved=False))
    def access(table):
        return next(row for c in frames(table) for row in c['footprint'] if row[2]=='STORE')
    test(lambda table:access(table).__setitem__(3,0))
    test(lambda table:next(r for r in table['provider']['regions'] if r['effects']['uses'].get('external'))
         ['effects']['uses'].pop('external'))
    test(lambda table:access(table).__setitem__(4,'-0'))
    test(lambda table:next(c['footprint'] for c in frames(table) if c['footprint']).pop())
    test(lambda table:next(c['footprint'] for c in frames(table) if len(c['footprint'])>1).reverse())
    test(lambda table:next(frames(table))['excluded'].append(-1))
    test(lambda table:next(p for c in frames(table) for p in c['conditions']
                           if p[1]=='external').pop())
    test(lambda table:next(r for c in frames(table) for r in c['returns']
                           if r[3]).__setitem__(1,False))
    auxiliary=next(name for name in images if name!='provider')
    test(lambda table:table[auxiliary]['regions'][1].update(start=table[auxiliary]['regions'][1]['start']+4))
    test(lambda table:table[auxiliary]['launches'].pop())
    test(lambda table:next(r for r in table[auxiliary]['regions'] if r['accesses'])
         ['accesses'][0].__setitem__(1,nop))
    test(lambda table:next(r for r in table[auxiliary]['regions'] if r['system'])
         ['system'][0].__setitem__(2,'nop'))
    print('Refused missing and invented coverage, duplicate ownership, alias permutation and changed text')


if __name__=='__main__':
    from series import current
    challenge(Path(sys.argv[1]) if sys.argv[1:] else current())

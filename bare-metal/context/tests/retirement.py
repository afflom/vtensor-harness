"""Project one retirement law onto control, ordinary frame and settlement.

Scope begins after ordinary entry and post-decode checks. The imported
sequential semantics do not certify inter-core visibility or progress.
"""
import json
from import_sail import DEST,FILES,REVISION,check
from control import WORD

source=json.loads(DEST.read_bytes())
check(source['revision']==REVISION and source['sources']==FILES,'foreign ISA sources')
WORDS={int(word):law for word,law in source['words'].items()}


def entry_guards(regions):
    # A local retirement law begins after this check. The enclosing program
    # must still establish every admissible entry, or its exception path.
    sites=[[r['start']+i*WORD,word] for r in regions for i,word,_ in r['system']
           if word in WORDS]
    return [source['postDecode'],sites]


def validate_row(word,row):
    """Independently bind a Sail leaf to the actual lifted operands."""
    law=WORDS.get(word)
    if law is None:
        return
    events=[]
    for kind,out,args in row:
        if kind=='COPY' and out and out[0]=='unique' and len(args)==1 and args[0][0]=='const':
            continue
        check(kind=='CALLOTHER' and out is None,'unexpected architectural definition')
        check(all(arg[0]=='const' for arg in args[1:]),'dynamic system operand')
        ports=[arg[1] for arg in args[1:]]
        # SLEIGH carries an additional nXS switch for DSB. The imported
        # base architecture only establishes the ordinary (non-nXS) event.
        if args[0]=='DataSynchronizationBarrier':
            check(ports and ports.pop()==0,'unadmitted synchronization extension')
        events.append((args[0],ports))
    expected=[(law['event'][0],law['ports'])] if law['event'] else []
    check(events==expected,'different Sail and SLEIGH effects')


def project(sites,continuity):
    """Keep the ordered effect, operand domain and monitor writes at each site."""
    check(continuity['admitted']==[[i,w] for i,w,_ in sites if w in WORDS],
          'unaccounted post-decode assumption')
    external={}
    for index,micro,kind,*_ in continuity['footprint']:
        if kind=='CALLOTHER':
            external.setdefault(index,[]).append(micro)
    observations=[]
    prior=-1
    for index,word,operation in sites:
        check(index>prior,'unordered system sites')
        prior=index
        law=WORDS.get(word)
        if law is None:
            continue
        check(operation==law['instruction'],'foreign instruction')
        calls=external.get(index,[])
        check(len(calls)==int(bool(law['event'])),'different external effect count')
        if calls:
            observations.append([index,calls[0],word,law['clause'],law['event'],law['writes']])
    return observations


def frame_basis(region,instances):
    """A live continuation may depend on any mixture of known and opaque sites."""
    by_site={region['start']+i*WORD:(word,event[0])
             for i,_,word,_,event,_ in region['retirements']}
    basis=[]
    for pc,kind,name in instances:
        check(kind=='external','wrong observation')
        entry=by_site.get(pc)
        if entry:
            check(entry[1]==name,'wrong external operation')
        basis.append(entry[0] if entry else None)
    return basis


def external_family(basis):
    from families import OPEN,Conditional
    def apply(environment):
        program,claim=environment
        needs=[]
        for word,(pc,kind,name) in zip(basis,claim[2],strict=True):
            law=WORDS.get(word)
            if not law or not law['event']:
                return OPEN
            check(kind=='external' and law['event'][0]==name,'external binding changed')
            # The admitted leaves affect only ordering or local monitor
            # state. No assumption about completion, DMA or device aliases.
            check(set(law['writes']) <= {'__exclusive_block_address'},'unresolved write')
            needs.append(('exception or system effect',(program,pc)))
        check(needs,'vacuous external claim')
        return Conditional(claim,tuple(needs))
    return apply

"""Proof schemas over indexed relations. Never transfer evidence between judgments."""
from collections import Counter, defaultdict, namedtuple
from hashlib import sha256
import json
import struct

from control import WORD, recover, transfer, closed_calls
from instructions import decode
from processor import PROFILE


def require(ok, message):
    if not ok:
        raise ValueError(message)


def address(value):
    return sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


OPEN = object()
# A law can discover additional premises while instantiating its operand
# coordinates. Only the common resolver can publish such a conclusion.
Conditional = namedtuple('Conditional',('conclusion','requires'))


class Families:
    """Partition by law and shared parameters. Retain the occurrence environment.

    A rule returns its own conclusion, never a verdict about all members of
    a bucket. Lifting one lemma requires discharging every local premise.
    """
    def __init__(self, need, prove):
        self.need, self.prove = need, prove
        self.groups = defaultdict(list)
        self.assumptions = {}

    def qualify(self,target,claim):
        context=self.assumptions.get(target)
        return dict(assuming=context,consequence=claim) if context else claim

    def application(self,target,premises):
        # Deduction under the same hypotheses is local. At any change of
        # context, the consumer must establish each missing hypothesis.
        context=self.assumptions.get(target,())
        return tuple(dict.fromkeys((*premises,*(h for p in premises
            for h in self.assumptions.get(p,()) if h not in context))))

    def instance(self, judgment, coordinate, claim, basis, environment, premises=(), *, under=()):
        target=judgment,coordinate
        if under:
            require(target not in under and len(set(under))==len(under),'invalid proof context')
            self.assumptions[target]=tuple(under)
        self.need(judgment,coordinate,self.qualify(target,claim))
        self.groups[judgment, address(basis)].append((coordinate, basis, environment, tuple(premises)))

    def resolve(self, rules, required, verified):
        # Least fixed point. A cycle cannot bootstrap its own evidence.
        for context in self.assumptions.values():
            require(all(h in required and h not in self.assumptions for h in context),
                    'undeclared or hypothetical authority')
        result = defaultdict(list)
        pending = {}
        joins = {}
        definitions = {}
        for (kind, identity), uses in self.groups.items():
            basis = uses[0][1]
            instantiate = rules[kind](basis)
            for key, value, env, premises in uses:
                target = (kind,key)
                require(value == basis, 'aliased law parameters')
                require(all(p in required for p in premises), 'undeclared rule premise')
                witness = instantiate(env)
                if isinstance(witness,Conditional):
                    require(witness.requires and all(p in required for p in witness.requires),
                            'missing physical prerequisite')
                    premises=tuple(dict.fromkeys((*premises,*witness.requires)))
                    witness=witness.conclusion
                if witness is OPEN:
                    continue
                premises=self.application(target,premises)
                witness=self.qualify(target,witness)
                require(address(witness) == address(required[target]), 'wrong conditional conclusion')
                require(target not in pending and target not in verified,'ambiguous rule producer')
                joins[target] = premises
                pending[target] = witness
                definitions[target] = address([kind,identity,env])

        # Every constructor application uses the same Prism proof compiler
        # as subsequent evidence. Publish only after an independent rank,
        # support and ordered-term replay on the exact occurrence domain.
        from proof_plan import compile_plan, replay
        require(verified.keys()<=required.keys(),'foreign premise')
        keys=sorted(required)
        index={k:i for i,k in enumerate(keys)}
        rows=[]
        for k in keys:
            guards=[(p,address(required[p])) for p in self.assumptions.get(k,())]
            if k in verified:
                require(address(verified[k])==address(required[k]),'changed initial evidence')
            rows.append(dict(claim=address([k,required[k],guards]),
                             seed=address(verified[k]) if k in verified else None,
                             deps=[index[p] for p in joins[k]] if k in joins else None,
                             law=definitions.get(k)))
        plan=compile_plan(rows)
        marked=replay(rows,plan)
        self.program=dict(program=plan['program'],execution=address(plan),graph=address(rows),
                          required=len(rows),known=len(verified),established=len(marked),
                          open=len(plan['residual']),gates=plan['gates'],conjunctions=plan['steps'])
        for i in plan['order']:
            if i in marked and keys[i] in pending:
                target=keys[i]
                require(all(p in verified for p in joins[target]),'missing publication prerequisite')
                self.prove(*target,pending[target])
        require(verified.keys()=={keys[i] for i in marked},'publication mismatch')
        for (kind, identity), uses in self.groups.items():
            resolved = [key for key,_,_,_ in uses if (kind,key) in verified]
            result[kind].append([identity, len(uses), len(resolved),
                                 address([(k,e,self.assumptions.get((kind,k),()),joins.get((kind,k),p))
                                          for k,_,e,p in uses]), address(resolved)])
        return {kind:sorted(rows) for kind, rows in result.items()}, joins


def check_encoding(word,op):
    # UDF is permanently undefined, outside the usual exception class.
    require(word >> 16 != 0 and op.split()[0]!='udf','unadmitted undefined instruction')


def control_family(frame):
    # Recover the literal cut, function intervals, direct targets and
    # possible returns without reading the compiler's region table.
    image, ends = frame

    def apply(env):
        start, actual = env
        require(actual == image and start in ends, 'foreign control owner')
        return ends[start]
    return apply


def system_family(encoded):
    # Project the imported effect onto ordinary post-decode control.
    # Settlement must still account for the original, ordered event.
    from retirement import WORDS
    require(type(encoded) is int and 0 <= encoded < 1 << (8*WORD)
            and encoded >> 24 in (0xd4, 0xd5), 'not a system/exception word')
    with decode() as disassemble:
        operation, = disassemble(struct.pack('<I', encoded), 0)
    law=WORDS.get(encoded)
    require(law is None or operation==law['instruction'],'decoder disagreement')

    def apply(env):
        start, stop, pc, actual, text = env
        require(start <= pc < stop and pc % WORD == 0 and pc+WORD <= stop
                and actual == encoded and text == operation, 'invalid system occurrence')
        transfer(pc, encoded, text)
        return [encoded,operation,law] if law is not None else OPEN
    return apply


def lifecycle_family(steps):
    # Refusal (None) is an actual outcome, distinct from no evidence.
    table = {(state,event):result for state,event,result in steps}
    require(len(table) == len(steps), 'ambiguous transition')
    def apply(env):
        require(tuple(env) in table, 'unobserved transition')
        return table[tuple(env)]
    return apply


def bounds_family(plan):
    # The independent reader reconstructs the plan and join cut from the
    # admitted domains. Check the mathematical bound, never infer machine
    # instruction equivalence or float rounding from representability.
    shape = plan['graph']['shape']
    maximum = int(plan['graph']['maximum'])
    bits = int(plan['result'].removeprefix('i'))
    require(plan['result'] == 'i'+str(bits) and bits > 0 and
            0 <= maximum < 1 << (bits-1), 'insufficient signed result')
    require(shape[0] is None and all(type(n) is int and n > 0 for n in shape[1:]),
            'empty arithmetic domain')

    def apply(env):
        require(plan == env, 'unrelated arithmetic plan')
        return plan
    return apply


def audit_control(binary, graph, receipt):
    spans, transfers, launches, summary = recover(graph, receipt, PROFILE)
    sinks=closed_calls(transfers,(r['start']+i*WORD for r in binary['regions'] for i,_,_ in r['system']))
    require(graph['image'] == binary['image'] and address(graph) == binary['control'],
            'wrong control relation')
    regions = binary['regions']
    actual = [(r['start'],r['start']+r['words']*WORD) for r in regions]
    require(actual == spans and sum(r['words'] for r in regions) == summary['words'],
            'unowned words or changed literal boundary')
    require(binary['launches'] == [list(pair) for pair in sorted(launches.items())],
            'changed launch target')
    require([r['start']+i*WORD for r in regions for i in r['registerTransfers']] ==
            [pc for pc,(op,_) in transfers.items() if op in ('br','blr')], 'changed indirect sites')
    require([r['start']+i*WORD for r in regions for i,_ in r['returns']] ==
            [pc for pc,(op,_) in transfers.items() if op == 'ret'], 'changed return sites')
    entries = receipt['processor']['functions']
    outside = Counter()
    for region in regions:
        name = region['entry']
        if name is None:
            outside.update(' '.join(op.split()) for _,_,op in region['system'])
        else:
            entry = entries.get(name)
            require(entry and entry['address'] == region['start']
                    and entry['instructions'] == region['words']
                    and Counter(entry['operations']) == region['operations'], 'changed processor entry')
    require(outside == receipt['outside']['systemSites'], 'changed outside effects')

    return (binary['image'], dict(spans)), transfers, sinks


def instances(directory):
    from integer import precision, model, root
    carrier = json.loads((directory/'carriers.json').read_bytes())
    plans = precision(model(root/'system/decoder.json'),carrier)
    unique = {address(plan):plan for plan in plans.values()}
    require(unique, 'no arithmetic plans')
    print('import Families')
    for key, plan in sorted(unique.items()):
        budget = int(plan['graph']['maximum'])
        bits = int(plan['result'][1:])
        print(f'theorem prefix_{key} (xs ys : List Int)')
        print(f'    (bound : ((xs ++ ys).map Int.natAbs).sum ≤ {budget}) :')
        print(f'    xs.sum.natAbs < 2 ^ ({bits} - 1) :=')
        print(f'  Families.signedPrefix {budget} {bits} (by decide) xs ys bound')


if __name__ == '__main__':
    from series import current
    instances(current())

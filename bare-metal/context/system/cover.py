"""Lower an ordered union onto capacity-constrained parallel observations.

The only target required here is a read-only, equal-cost map and associative
reduction. Each participant borrows intervals, never a copy of their bytes.
"""
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from time import thread_time_ns, monotonic_ns
import hashlib
import json


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


@dataclass(frozen=True)
class Cover:
    cardinality: int
    capacity: int
    peak: int
    offsets: tuple
    intervals: tuple

    @property
    def participants(self):
        return len(self.offsets)-1


def quotient(n,d):
    return -(-n//d)


def partition(runs, limit, capacity):
    """Lexicographic optimum for equal units over contiguous packed ranks."""
    require(type(capacity) is int and capacity>0, 'missing observation capacity')
    previous = -1
    size = 0
    # Snapshot the directory before issuing any effect.
    spans = tuple(tuple(pair) for pair in runs)
    for begin,end in spans:
        require(type(begin) is int and type(end) is int and previous<begin<end<=limit,
                'noncanonical projection coverage')
        size += end-begin
        previous = end
    require(size>0, 'empty observation domain')
    peak = quotient(size,capacity)
    count = quotient(size,peak)
    cuts = tuple(i*size//count for i in range(count+1))
    # Invert packed rank at the union of participant and extent boundaries.
    # No array proportional to the number of coefficients or pages.
    intervals = []
    rank = 0
    edge = 1
    for lo,hi in spans:
        while lo<hi:
            n = min(hi-lo,cuts[edge]-rank)
            intervals.append((edge-1,lo,rank,n))
            lo += n
            rank += n
            if rank==cuts[edge]:
                edge += 1
    require(rank==size and edge==count+1,'unresolved coverage')
    return Cover(size,capacity,peak,cuts,tuple(intervals))


@dataclass(frozen=True)
class Program:
    digest: object
    join: object
    plan: object
    identity: str


def lower(law):
    """Resolve primitive signatures and linear effects before granting access."""
    require(set(law)=={'domain','coordinates','effects','observation','reduction','placement','validity'},
            'unknown observation dependency')
    require(law['domain']=='ordered disjoint extents' and
            law['coordinates']==dict(source='page',destination='ordinal',evidence='source'),
            'unknown index projection')
    signatures = {'acquire':('authenticated directory','private projection'),
                  'freeze':('private projection','immutable projection'),
                  'observe':('immutable projection','page observations'),
                  'join':('page observations','coverage'),
                  'publish':('coverage','verified projection')}
    port = 'authenticated directory'
    for effect,source,target in law['effects']:
        require(port==source and signatures.pop(effect,None)==(source,target),
                'unresolved acquisition effect')
        port = target
    require(not signatures and port=='verified projection','incomplete acquisition')
    require(law['validity']==['sealed identity','sealed length','exclusive construction','complete coverage'],
            'incomplete validity contract')
    relation,(op,operand),reference = law['observation']
    digest = {'sha256':hashlib.sha256}.get(op)
    require(digest and (relation,operand,reference)==('equal','destination','leaf'),
            'unknown integrity observation')
    reduction,key,condition = law['reduction']
    join = {'minimum':min}.get(reduction)
    require(join and (key,condition)==('source','mismatch'),'unordered refusal')
    location = law['placement']
    require(set(location)=={'capacity','unit','objective'} and location['capacity']=='affinity' and
            location['unit']=='page','unauthorized physical domain')
    solvers = {('minimum peak units','minimum participants','balanced contiguous cuts'):partition}
    plan = solvers.get(tuple(location['objective']))
    require(plan,'unsupported placement law')
    identity = hashlib.sha256(json.dumps(law,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    return Program(digest,join,plan,identity)


def observe(program, cover, data, leaves, page):
    """Evaluate disjoint ranks. Join by source order, independent of completion."""
    start = monotonic_ns()
    jobs = [[] for _ in range(cover.participants)]
    for owner,lo,at,n in cover.intervals:
        jobs[owner].append((lo,at,n))
    width = program.digest().digest_size

    def execute(job):
        began = thread_time_ns()
        seen = 0
        for source,rank,n in job:
            for i in range(n):
                pos = (rank+i)*page
                leaf = (source+i)*width
                seen += 1
                if program.digest(data[pos:pos+page]).digest()!=leaves[leaf:leaf+width]:
                    return source+i,seen,thread_time_ns()-began
        return None,seen,thread_time_ns()-began

    # The caller owns one participant. Every outstanding borrow ends before
    # an exception can close the sealed mapping, even on a failed worker.
    if len(jobs)==1:
        parts = [execute(jobs[0])]
    else:
        with ThreadPoolExecutor(max_workers=len(jobs)-1) as pool:
            pending = [pool.submit(execute,job) for job in jobs[1:]]
            parts = [execute(jobs[0]),*(task.result() for task in pending)]
    bad = program.join((key for key,_,_ in parts if key is not None),default=None)
    if bad is not None:
        raise ValueError(f'invalid coefficient page {bad}')
    for i,(_,seen,_) in enumerate(parts):
        require(seen==cover.offsets[i+1]-cover.offsets[i],'incomplete observation')
    return monotonic_ns()-start,sum(cpu for _,_,cpu in parts)

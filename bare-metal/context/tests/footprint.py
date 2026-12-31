"""Measure a lossless single-copy page representation, with no disk or ROM credit."""
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import struct

from readiness import classify, read, require, base
from placement import symbol


def measure():
    path = base/'image/kernel.elf'
    data = path.read_bytes()
    stamp = sha256(data).hexdigest()
    require(stamp == (base/'image/identity').read_text().strip(), 'unsealed firmware')
    graph = read('.local/system/graph.json')
    page = graph['page']
    section, = struct.unpack_from('<Q', data, 40)
    size, count = struct.unpack_from('<HH', data, 58)
    end = section + size*count
    magic, length = struct.unpack_from('<8sI', data, end)
    start = end+struct.calcsize('<8sI')
    descriptor = json.loads(data[start:start+length])
    require(magic == b'PRISMIMG' and descriptor['elf'] == sha256(data[:end]).hexdigest()
            and descriptor['page'] == page and descriptor['length'] == graph['bytes'], 'unbound ELF')
    boundary = start+length
    require(0 < boundary <= len(data) and len(data) == -(-boundary//page)*page
            and not any(data[boundary:]), 'incorrect firmware extent or padding')
    address = descriptor['leaves']
    digest = sha256().digest_size
    pages = -(-graph['bytes']//page)
    require(address+pages*digest <= end, 'hash table exceeds executable')
    leaves = data[address:address+pages*digest]
    require(leaves == (base/'.local/system/image.pages').read_bytes(), 'unbound identities')
    domains = defaultdict(set)
    admission = read('system/decoder.json')['admission']['prismModel']
    relations = admission['facets']['desiredState']['execution']['relations']
    runs, bill = classify(graph, read('.local/system/stages.json'), read('.local/operands.json')['parameters'],
                          relations, domains=domains)
    require(runs == descriptor['shared'], 'independent projection set differs')
    whole = set().union(*domains.values())
    require(whole == set(range(pages)), 'incomplete coverage')
    admitted = set().union(*(ids for kind, ids in domains.items() if kind != 'outsideObservation'))
    def cost(ids):
        distinct = {leaves[i*digest:(i+1)*digest] for i in ids}
        return dict(pages=len(ids), distinctPages=len(distinct), bytes=len(distinct)*page)
    invariant = cost(domains['invariant'])
    require(invariant['pages'] == bill['pageCount'], 'inconsistent invariant coverage')
    bank, stack = symbol(path)
    memory = read('system/board.json')['admission']['prismModel']['facets']['desiredState']['execution']['memory']
    return dict(firmware=stamp, decoder=admission['modelKappa'], pageBytes=page,
                descriptorEnd=boundary,
                linkedEndOffset=bank-memory['ram'], primaryStackBytes=stack,
                invariant=invariant, allAdmittedBranches=cost(admitted), checkpoint=cost(whole))


if __name__ == '__main__':
    print(json.dumps(measure(), indent=2))

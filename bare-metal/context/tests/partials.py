"""Count actual shared minima on a fresh VM frontier, outside timed inference."""
from pathlib import Path
import hashlib, json, os, re, subprocess, sys, tempfile
from collections import Counter
base = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(base / 'system'))
from media import Image
from native_libraries import libraries

def geometry():
    # Read the same SDK definitions the linked decoder uses.
    program = """
    use prism_products::{layout::*, LANES, SUMS};
    fn main() {
        println!("{} {} {} {} {} {} {}",LANES,SUMS,HALF_BYTES,SCALE_BYTES,FACTOR_BITS,FACTOR_MASK,NIB);
    }
    """
    with tempfile.TemporaryDirectory() as temp:
        exe = Path(temp) / 'geometry'
        subprocess.run(['rustc', '--edition=2021', '-Cpanic=abort', *libraries('prism_products'), '-', '-o', exe],
                       input=program.encode(),check=True)
        return tuple(map(int,subprocess.check_output([exe]).split()))

def audit(image,trace):
    lanes,groups,half,scales,bits,mask,nibble = geometry()
    plan = base / '.local/system'
    stages = json.loads((plan/'stages.json').read_text())
    weights = json.loads((plan/'graph.json').read_text())['bindings']
    leaves = (plan/'image.pages').read_bytes()
    execution=json.loads((base/'system/decoder.json').read_bytes())['admission']['prismModel']['facets']['desiredState']['execution']
    advance=execution['runtime']['sequence']['terminal']['advance']
    source=(plan/'workloads.rs').read_text()
    body,=re.findall(r'macro_rules! '+re.escape(advance)+r' \{(.*?)\}\}; \}',source,re.S)
    retained=set(re.findall(r'Port::(\w+)',body))
    ports=execution['relations']['reads']
    first = trace.split('CONTINUATION reused ')[1]
    reused, added = map(int,re.match(r'(\d+) added (\d+)',first).groups())
    if reused or not added or 'PRODUCTS reused 0 mixtures 0 ' not in first:
        raise ValueError('requires a fresh, uncached frontier')
    omitted = int(re.search(r'omitted_mlp_positions (\d+)',first)[1])
    def selections(w):
        offset,length,fmt,width,rows,count,_ = w
        assert fmt in affine and count == 1 and width % lanes == 0
        blocks = width // lanes
        stride,rem = divmod(length,rows*blocks)
        assert not rem
        page = volume.info['page']
        start,delta = divmod(offset,page)
        end = (offset+length+page-1)//page
        data = os.pread(volume.fd,(end-start)*page,volume.base+start*page)
        for i in range(end-start):
            h = hashlib.sha256(data[i*page:(i+1)*page]).digest()
            if h != leaves[(start+i)*len(h):(start+i+1)*len(h)]:
                raise ValueError('coefficient page identity mismatch')
        for row in range(rows):
            for block in range(blocks):
                at = delta + (row*blocks+block)*stride + 2*half
                f = data[at:at+scales]
                for j in range(groups//2):
                    m = f[groups//2+j]
                    yield block,j,m & mask
                    yield block,groups//2+j,(f[groups+j] >> nibble) | ((m >> bits) << nibble)
    # Derive private row visits from the admitted projection relation.
    # The output observer has its own reduction and never enters apply.
    projection=json.loads((base/'system/console.json').read_text())['admission']['prismModel']['facets']['desiredState']['execution']['projection']
    domain=projection['domain']
    affine={domain['wire'][wire] for wire,method in projection['binding'].items()
            if domain['consumers'][method]==domain['consumers']['AffineFour']}
    totals = Counter()
    by_format = Counter()
    with Image(image,(base/'checks/volume.sha256').read_text().strip()) as volume:
        at=volume.info['leaves']
        assert volume.elf[at:at+len(leaves)] == leaves
        for stage in stages:
            layer=stage['layer']
            live=added - (omitted if stage == stages[-1] else 0)
            for port in stage['ports']:
                w=weights.get(f'blk.{layer}.{port}.weight')
                if not w or w[2] not in affine or w[5]!=1:
                    continue
                # Late feed-forward observations can be suppressed by the
                # final state-only successor. State production still runs.
                owners=added if port in retained else live
                assert w[3]%lanes==0
                demand=owners*(w[3]//lanes)
                totals.update(bindings=demand,row_uses=demand*w[4]*groups)
                by_format[w[2]] += demand*w[4]
            if not live:
                continue
            def singleton(role):
                value,=(weights[f'blk.{layer}.{port}.weight'] for port in ports[role]
                        if port in stage['ports'] and weights[f'blk.{layer}.{port}.weight'][5]==1)
                return value
            gate,up = map(singleton, ('gate','up'))
            assert gate[3] == up[3] and gate[0] != up[0]
            entries=set(selections(gate))
            reads=Counter(selections(up))
            hits=sum(n for key,n in reads.items() if key in entries)
            totals.update(blocks=live*(gate[3]//lanes), up_reads=live*sum(reads.values()),
                          up_reusing_gate=live*hits, shared_entries=live*len(entries.intersection(reads)),
                          distinct_entries=live*len(entries.union(reads)),
                          reads=live*(gate[4]+up[4])*(gate[3]//lanes)*groups)
    built,shared,terms,uses = map(int,re.search(
        r'PARTIAL built_blocks (\d+) shared_blocks (\d+) terms (\d+) uses (\d+)',first).groups())
    from continuity import placements
    physical = placements(first, affine)
    assert {k:v['direct']+v['indexed'] for k,v in physical.items()} == by_format
    assert sum(v['bindings'] for v in physical.values()) == built + shared <= totals['bindings']
    assert sum(v['indexed'] for v in physical.values())*groups == uses
    assert shared <= totals['blocks'] and terms == built*groups*(mask+1)
    assert uses + sum(v['direct'] for v in physical.values())*groups == totals['row_uses']
    assert 0 < totals['reads'] <= totals['row_uses'] and 0 < totals['up_reusing_gate'] <= totals['up_reads']
    totals['placement'] = physical
    return totals

if __name__ == "__main__":
    print(json.dumps(audit(sys.argv[1],Path(sys.argv[2]).read_text()),sort_keys=True,indent=2))

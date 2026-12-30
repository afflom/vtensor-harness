"""Count actual shared minima on a fresh VM frontier, outside timed inference."""
from pathlib import Path
import hashlib, json, os, re, subprocess, sys, tempfile
from collections import Counter
base = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(base / 'system'))
from media import Image

def geometry():
    # Read the same SDK definitions the linked decoder uses.
    program = """
    use prism_products::{layout::*, LANES, SUMS};
    fn main() {
        println!("{} {} {} {} {} {} {}",LANES,SUMS,HALF_BYTES,SCALE_BYTES,FACTOR_BITS,FACTOR_MASK,NIB);
    }
    """
    deps = base / 'target/release/deps'
    lib, = deps.glob('libprism_products-*.rlib')
    with tempfile.TemporaryDirectory() as temp:
        exe = Path(temp) / 'geometry'
        subprocess.run(['rustc', '--edition=2021', '-Cpanic=abort', '-L', 'dependency='+str(deps),
                        '--extern', 'prism_products='+str(lib), '-', '-o', exe],
                       input=program.encode(),check=True)
        return tuple(map(int,subprocess.check_output([exe]).split()))

def audit(image,trace):
    lanes,groups,half,scales,bits,mask,nibble = geometry()
    plan = base / '.local/system'
    stages = json.loads((plan/'stages.json').read_text())
    weights = json.loads((plan/'graph.json').read_text())['bindings']
    leaves = (plan/'image.pages').read_bytes()
    first = trace.split('CONTINUATION reused ')[1]
    reused, added = map(int,re.match(r'(\d+) added (\d+)',first).groups())
    if reused or not added or 'PRODUCTS reused 0 mixtures 0 ' not in first:
        raise ValueError('requires a fresh, uncached frontier')
    omitted = int(re.search(r'omitted_mlp_positions (\d+)',first)[1])
    def selections(w):
        offset,length,fmt,width,rows,count,_ = w
        assert fmt in (12,13) and count == 1 and width % lanes == 0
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
    totals = Counter()
    with Image(image,(base/'checks/volume.sha256').read_text().strip()) as volume:
        at=volume.info['leaves']
        assert volume.elf[at:at+len(leaves)] == leaves
        for stage in stages:
            layer=stage['layer']
            live=added - (omitted if stage == stages[-1] else 0)
            if not live:
                continue
            gate,up = [weights[f'blk.{layer}.ffn_{role}_shexp.weight'] for role in ('gate','up')]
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
    assert built == shared == totals['blocks'] and terms == built*groups*(mask+1)
    assert totals['reads'] == uses and 0 < totals['up_reusing_gate'] <= totals['up_reads']
    return totals

if __name__ == "__main__":
    print(json.dumps(audit(sys.argv[1],Path(sys.argv[2]).read_text()),sort_keys=True,indent=2))

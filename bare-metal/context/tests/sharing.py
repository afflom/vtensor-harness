"""Compare the deployed guest and shared host decoder with pre-change controls."""
import json
import re
from pathlib import Path

base = Path(__file__).resolve().parents[1]
checks = base / 'checks'
run = checks / 'shared'

def read(name):
    return (run / name).read_text()

def require(ok, message):
    if not ok:
        raise ValueError(message)

def receipt(trace):
    return re.findall(r'^prediction (\d+) token (\d+) scores (\d+) (blake3:[0-9a-f]{64}) bytes (.*)$', trace, re.M)

def compare(trace, control):
    got, expected = receipt(trace), receipt(control)
    require(got and got == expected, 'changed prediction, score digest, or position')
    require('state Cold' in trace and 'FAIL' not in trace, 'incomplete provider run')
    return [dict(position=int(p), token=int(token), scores=int(n), digest=h) for p, token, n, h, _ in got]

def sharing(trace, *, exact_readout=False):
    rows = re.findall(r'^SHARING evaluated (\d+) prepared (\d+) avoided (\d+) borrowed_bytes (\d+) stitched_bytes (\d+)$', trace, re.M)
    totals = re.findall(r'^CONTRACTIONS .* streamed_bytes (\d+) ', trace, re.M)
    spaces = re.findall(r"^WORKSPACE transient_pages (\d+)$",trace,re.M)
    extents = re.findall(r'^EXTENTS reads (\d+) verified (\d+) direct_bytes (\d+) transient_bytes (\d+) resident_pages (\d+)$',trace,re.M)
    fills = re.findall(r'^CONTRACTIONS .* fills (\d+) distinct_pages ',trace,re.M)
    page = json.loads((base/'.local/system/graph.json').read_text())['page']
    result = []
    for values, total, delivery, filled, space in zip(rows, totals, extents, fills, spaces, strict=True):
        reads,verified,direct,transient,resident = map(int,delivery)
        require(0 <= reads <= verified == int(filled), 'incorrect transfer count')
        require(direct + transient == page*verified, 'missing or duplicated transferred bytes')
        n, prepared, avoided, borrowed, copied = map(int, values)
        if exact_readout:
            require('WORK rms_hyper_delta [0, 0, 0]' in trace and 'frontier ' not in trace,
                    'identical input advanced causal state')
            require(n == prepared == avoided == borrowed == copied == int(total) == verified == 0
                    and 'PRODUCTS reused 1 mixtures 0' in trace, 'expected a single readout hit')
        else:
            require(n == prepared + avoided and 0 < prepared < n, 'invalid block accounting')
            require(borrowed + copied == int(total) and borrowed > 0, 'invalid byte accounting')
        result.append(dict(products=n, preparations=prepared, repeated_preparations_avoided=avoided,
                           streamed_bytes=int(total), borrowed_bytes=borrowed, stitched_bytes=copied,
                           reads=reads, verified_pages=verified, direct_install_bytes=direct,
                           transient_bytes=transient, resident_pages=resident, transient_pages=int(space)))
    require(result, 'missing sharing receipt')
    return result

guest = read('vm.log')
host = read('live.log')
root = re.search(r'^ADMITTED (\w+)',guest,re.M)[1]
session = read('session.log')
surface, width = re.search(r'^SURFACE ([0-9a-f]{64}) workers (\d+)$',guest,re.M).groups()
lanes = int(width)
require(lanes > 0 and 'SURFACE '+surface+' workers 1\n' in host,'different host source or invalid width')
# Captured observations belong to the activation that produced them.
constants = read('activation.rs')
def identity(name):
    return bytes(map(int, re.search(name+r': .*?=\[([0-9,]+)\]',constants)[1].split(','))).hex()
require(surface == identity('SURFACE_ID'), 'wrong compiled surface')
require('ADMITTED '+identity('SERIAL_ID')+' ' in host,'wrong serial admission')
require((root == identity('SERIAL_ID')) == (lanes == 1),'incorrect width admission')
def joins(trace, count, *, readout=False):
    require('TEAM cpus '+width+' ' in trace and 'SURFACE '+surface+' workers '+width+'\n' in trace, 'wrong team')
    values = re.findall(r'^TEAM joined (\d+) worker_batches (\d+)(?: available \d+)?$',trace,re.M)
    require(len(values)==count, 'missing join')
    for i,(w,n) in enumerate(values):
        if readout and i == 1:
            require((w,n)==('1','0'), 'unnecessary repeat dispatch')
        else:
            require(w==width and (int(n)>0)==(lanes>1),'worker did not complete')
    require(f'DONE requests {count} state Cold' in trace,'missing shutdown')
    return [int(n) for _,n in values]
batches, = joins(guest,1)
has_continuation = 'CONTINUATION reused ' in session
turn_batches = joins(session,2,readout=has_continuation)
for s in [session,read('save.log'),read('resume.log')]:
    require('ADMITTED '+root+' ' in s, 'different build used for validation')
require(read('vm.out') == read('reference.out'), 'guest bytes differ')
require(read('answers.txt') == (checks/'control.out').read_text(), 'wrong conversation answers')
require('HISTORY reads 0 writes 0' in guest, 'unexpected context I/O')
require('RESUMED ' in read('resume.log') and ' writes 0 ' in read('resume.log'), 'resume rewrote prefix')
require('Exact prefix round trip' in read('checkpoint.log'), 'prefix mismatch')
require('context identity mismatch' in read('corrupt.log') and 'READY Ready' not in read('corrupt.log'), 'damaged checkpoint admitted')
require('One preparation per block' in read('contract.log') and read('contract.log').strip().endswith('VERIFIED'), 'missing SDK comparison')
require('Native refused an altered system prefix' in read('admission.log'), 'missing admission check')
vm_positions = re.search(r'^frontier 0\.\.(\d+)',guest,re.M)
require(vm_positions and int(vm_positions[1]) > 1, 'guest test needs distinct input positions')
vm_work, = sharing(guest)
require(vm_work['products']==sum(map(int,re.findall(r'^FORMAT .* blocks (\d+) ticks ',guest,re.M))), 'format accounting')
require(vm_work['products']==int(re.search(r' blocks (\d+) state Ready',read('reference.log'))[1]), 'product count changed')
def breakdown(trace, clock=None):
    freq = int(re.search(r'ticks_per_second (\d+)',clock or trace)[1])
    ticks, io, verify = map(int,re.search(r'^TIME ticks (\d+) io (\d+) verify (\d+)',trace,re.M).groups())
    contractions = int(re.search(r'^STREAM blocks \d+ ticks (\d+)',trace,re.M)[1])
    require(contractions + io + verify <= ticks, 'overlapping work counters')
    return dict(transport=io/freq, verification=verify/freq, projection=contractions/freq,
                remaining=(ticks-io-verify-contractions)/freq)

seconds = breakdown(guest)
fills, distinct = map(int,re.search(r' fills (\d+) distinct_pages (\d+)',guest).groups())
require(fills == distinct, 'repeated cold page read')
mapped_pages = 0
if 'PHYSICAL ' in guest:
    mapped_pages, checked = map(int,re.search(r'^INTEGRITY sealed_pages (\d+) checked_pages (\d+)$',guest,re.M).groups())
    require(checked==fills and f'RESIDENCY shared_pages {mapped_pages} shared_fills 0 ' in guest,
            'a shared page was copied into guest RAM')
    vm_work.update(mapped_pages=mapped_pages)
vm_work.update(page_fills=fills,distinct_pages=distinct+mapped_pages)
baseline=json.loads((checks/'extent-control.json').read_text())
before=baseline['guest']
firmware=re.search(r'^firmware (\w+)',guest,re.M)[1]
serial = read('serial.log')
require(all(line in serial for line in ['firmware '+firmware,'SURFACE '+surface+' workers 1\n',
        'ADMITTED '+identity('SERIAL_ID')+' ','TEAM joined 1 worker_batches 0',
        'REJECT generation request outside model context','DONE requests 1 state Cold'])
        and not receipt(serial), 'single-core rejection failed')
if lanes > 1:
    changed = read('width.log')
    require('firmware '+firmware in changed and 'ADMITTED '+identity('SERIAL_ID')+' ' in changed, 'wrong target build')
    if 'CONTRACT ' in guest:
        contract = re.search(r'^CONTRACT [a-f0-9]{64}$',guest,re.M)[0]
        require(all(contract in trace for trace in (read('save.log'),changed,read('resume.log'))),
                'numerical contract changed with CPU width')
        require('RESUMED ' in changed and ' writes 0 ' in changed and not receipt(changed)
                and 'DONE requests 0 state Cold' in changed, 'cross-width restoration failed')
    else:
        # The recorded serial-admission experiment predates portable checkpoints.
        require('different provider' in changed and 'READY Ready' not in changed,'bad historical trace')
require('firmware '+firmware in read('extent.log') and 'Rejected interior coefficient page' in read('extent.log'), 'unverified corruption test')
require(vm_work['reads']<vm_work['verified_pages'], 'no request coalescing')
require(before['prompt']==read('raw.txt').strip() and before['predictions']==compare(guest,read('reference.log')), 'incompatible control')
for key in ['products','preparations','streamed_bytes','distinct_pages']:
    require(vm_work[key]==before['work'][key], 'unmatched work: '+key)
control = read('control-vm.log')
require(compare(control, guest)==before['predictions'], 'control changed scores')
require(read('control-vm.out')==read('vm.out'), 'guest text changed')
require(re.search(r'^boot .*$',guest,re.M)[0]==re.search(r'^boot .*$',control,re.M)[0], 'different disks')
# Compare the same logical operand union, preserving the raw transfer count.
def cold_claims(trace, mapped):
    claim, filled, distinct=re.search(r'^(CONTRACTIONS .*?) fills (\d+) distinct_pages (\d+)$',trace,re.M).groups()
    return claim,int(filled)+mapped,int(distinct)+mapped
require(cold_claims(guest,mapped_pages)==cold_claims(control,0),'different operand demand or coverage')
require(re.search(r'^firmware (\w+)',control,re.M)[1]==baseline['firmware'],'incorrect timing control')
require('DONE requests 1 state Cold' in control,'incomplete timing control')
control_seconds=float(re.search(r'^first_seconds (\S+)',control,re.M)[1])
require(breakdown(control)==before['timing_seconds'] and control_seconds==before['first_seconds'], 'different baseline duration')
require('firmware '+firmware in session and receipt(session)==receipt(guest)*2, 'repeat changed scores')
require(read('session.out') == read('vm.out')*2 and 'FAIL' not in session,'repeat bytes or failure')
if has_continuation:
    positions = vm_positions[1]
    require(re.findall(r'^CONTINUATION reused (\d+) added (\d+)',session,re.M)
            == [('0',positions),(positions,'0')], 'wrong causal boundary')
    turns = re.split(r'^CONTINUATION reused ',session,flags=re.M)[1:]
else:
    turns = re.split(r'^frontier 0\.\.',session,flags=re.M)[1:]
repeated=[]
for i,(part,workers) in enumerate(zip(turns,turn_batches,strict=True)):
    exact = has_continuation and i == 1
    work, = sharing(part, exact_readout=exact)
    if not exact:
        for key in ['products','preparations','streamed_bytes']:
            require(work[key]==vm_work[key], 'changed work on repeat '+key)
    repeated.append(dict(first_seconds=float(re.search(r'^first_seconds (\S+)',part,re.M)[1]),
                         timing_seconds=breakdown(part,session),worker_batches=workers,work=work))
require(repeated[1]['work']['verified_pages'] < repeated[0]['work']['verified_pages'], 'no residency benefit')
# Confirm that the first parallel implementation performed the same
# work. Its dispatcher priced transfer grouping using I/O alone.
io_only = json.loads((checks/'io-only-pricing.json').read_text())
old_trace = (checks/'io-only-pricing.log').read_text()
require('firmware '+io_only['firmware'] in old_trace and
        compare(old_trace,guest)==before['predictions'] and
        breakdown(old_trace)==io_only['guest']['timing_seconds'], 'different parallel control')
old_work, = sharing(old_trace)
require(old_work['verified_pages']==fills+mapped_pages and old_work['products']==vm_work['products']
        and old_work['reads']==io_only['guest']['work']['reads'], 'different parallel work')
parallel_control = dict(firmware=io_only['firmware'],workers=io_only['workers'],
                        reads=old_work['reads'],timing_seconds=breakdown(old_trace),
                        first_seconds=float(re.search(r'^first_seconds (\S+)',old_trace,re.M)[1]))
host_work = sharing(host)
require(len(host_work)==len((checks/'turns.txt').read_text().splitlines()),'incomplete dialogue')
intermediate=json.loads((checks/'first-extents.json').read_text())
require(intermediate['host']['predictions']==compare(host,(checks/'control.log').read_text()),'host control mismatch')
require('ADMITTED '+root+' ' in read('corrupt.log'), 'wrong checkpoint rejection build')
print(json.dumps(dict(provider=root, firmware=re.search(r'^firmware (\w+)',guest,re.M)[1],
    packed_cases=sum(map(int,re.findall(r'FORMAT \d+ cases (\d+)',read('contract.log')))),
    prior_host=[dict(reads=w['reads']) for w in baseline['host']['work']],
    surface=surface, serial_provider=identity('SERIAL_ID'), workers=lanes, worker_batches=batches,
    ram_mib=int((checks/'ram.mib').read_text()), repeat_experiment=repeated, prior_parallel=parallel_control,
    direct_only_host=[dict(reads=w['reads'],verified_pages=w['verified_pages']) for w in intermediate['host']['work']],
    prior_guest=dict(firmware=baseline['firmware'],
                     first_seconds=control_seconds,reads=before['work']['reads'],
                     stitched_bytes=before['work']['stitched_bytes'],timing_seconds=breakdown(control)),
    guest=dict(timing_seconds=seconds,prompt=(run/'raw.txt').read_text().strip(),positions=int(vm_positions[1]),
               boot_seconds=float(re.search(r'^boot_seconds (\S+)',guest,re.M)[1]),
               first_seconds=float(re.search(r'^first_seconds (\S+)',guest,re.M)[1]),
               predictions=compare(guest,read('reference.log')), work=vm_work),
    host=dict(turn_seconds=[dict(first_text=float(a),elapsed=float(b)) for a,b in
                            re.findall(r'([0-9.]+)s to first text, ([0-9.]+)s total',host)],
              predictions=compare(host,(checks/'control.log').read_text()),work=host_work,
              answers=read('answers.txt').splitlines()),
    checkpoint=read('checkpoint.log').strip()), indent=2))

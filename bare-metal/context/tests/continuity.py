"""Check an absolute completion, its extension, reset and divergence in one VM."""
from pathlib import Path
import argparse
from hashlib import sha256
import json
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def verify_projection(trace, *, archive=None):
    pins = json.loads(((archive or ROOT/'checks')/'provider.json').read_text())
    record = ((archive or ROOT/'system')/'decoder.json').read_bytes()
    if sha256(record).hexdigest() != pins['decoderRecord']:
        raise ValueError('unbound decoder admission')
    admission = json.loads((ROOT/'system/console.json').read_text())['admission']
    plan = admission['prismModel']['facets']['desiredState']['execution']['projection']
    domain = plan['domain']
    decoder, = re.findall(r'^DECODER (blake3:\S+)$',trace,re.M)
    if decoder != pins['decoder']:
        raise ValueError('unbound decoder program')
    program = json.loads(record)['admission']
    platform, = re.findall(r'^PLATFORM (blake3:\S+)$', trace, re.M)
    if platform != pins['platform'] or platform != program['prismModel']['facets']['desiredState']['execution']['runtime']['platform']:
        raise ValueError('unbound platform')
    rank, = re.findall(r'^RANK (blake3:\S+)$',trace,re.M)
    if program['modelKappa'] != decoder or rank != program['prismModel']['facets']['desiredState']['execution']['relations']['rank']:
        raise ValueError('unbound ranking program')
    arithmetic, = re.findall(r'^ARITHMETIC (blake3:\S+)$',trace,re.M)
    if arithmetic != pins['arithmetic']:
        raise ValueError('unbound scalar arithmetic')
    model, = re.findall(r'^Prism (blake3:\S+) ', trace, re.M)
    equations, = re.findall(r'^EQUATIONS activation (\S+) reduction (\S+)$', trace, re.M)
    if model != admission['modelKappa'] or equations != (domain['activation'], domain['reduction']):
        raise ValueError('unbound projection equations')
    if re.search(r'^IQ3 ', trace, re.M) or plan['sharing']['probe']:
        raise ValueError('live kernel trial')
    methods = {domain['wire'][key]: method for key, method in plan['binding'].items()}
    affine = {method for method, equation in domain['consumers'].items()
              if equation == domain['consumers']['AffineFour']}
    for part in re.split(r'^CONTINUATION reused ', trace, flags=re.M)[1:]:
        formats = set()
        blocks = ticks = 0
        for line in part.splitlines():
            if not line.startswith('FORMAT '):
                continue
            row = re.fullmatch(r'FORMAT (\d+) rows \d+ blocks (\d+) ticks (\d+)', line)
            if not row:
                raise ValueError('malformed projection receipt')
            key, count, elapsed = map(int, row.groups())
            if key in formats or key not in methods:
                raise ValueError('unknown or repeated projection receipt')
            formats.add(key)
            blocks += count
            ticks += elapsed
        stream, = re.findall(r'^STREAM blocks (\d+) ticks (\d+)$', part, re.M)
        if (blocks, ticks) != tuple(map(int, stream)):
            raise ValueError('unaccounted projection work')
    return methods, affine


def verify_history(parts, law, trace, *, native=False):
    """Every opening balance must be the preceding settlement for the same activation."""
    scope = law['scope']
    keys = {(fmt, mode): key for fmt, addresses in zip(law['contract']['formats'], scope['addresses'], strict=True)
            for mode, key in enumerate(addresses)}
    if len(set(keys.values())) != len(keys):
        raise ValueError('colliding economic identities')
    workers, = re.findall(r'^SURFACE [0-9a-f]+ workers (\d+)$', trace, re.M)
    if native:
        # virt::ticks reports elapsed nanoseconds.
        frequency = str(10**9)
    else:
        frequency, = re.findall(r'^ADMITTED [0-9a-f]+ ticks_per_second (\d+)$', trace, re.M)
    observed = {}
    count = 0
    actual = None
    for part in parts:
        basis, = re.findall(r'^COST_SCOPE (\S+) workers (\d+) frequency (\d+) direct (\d+) table (\d+) link (\d+) reused (\d+)$', part, re.M)
        if basis[:3] != (scope['relation'], workers, frequency) or not all(map(int, basis[3:6])):
            raise ValueError('unbound execution scope')
        if actual is not None and basis[:-1] != actual:
            raise ValueError('changed physical contract')
        actual = basis[:-1]
        interval = r' format (\d+) shared (\d+) direct (\d+) ticks (\d+) indexed (\d+) ticks (\d+) bindings (\d+) ticks (\d+) built (\d+) ticks (\d+)$'
        starts = re.findall('^COST_PRIOR (\\S+)'+interval, part, re.M)
        changes = re.findall('^PLACEMENT'+interval, part, re.M)
        if len(starts) != len(keys) or len(changes) != len(keys):
            raise ValueError('unsettled economic coordinates')
        inherited = False
        for start, change, (coord, address) in zip(starts, changes, keys.items(), strict=True):
            if start[0] != address or tuple(map(int, start[1:3])) != coord or change[:2] != start[1:3]:
                raise ValueError('foreign economic coordinate')
            prior = tuple(map(int, start[3:]))
            delta = tuple(map(int, change[2:]))
            if observed.get(coord, (0,)*len(prior)) != prior:
                raise ValueError('lost or fabricated prior observations')
            observed[coord] = tuple(a+b for a,b in zip(prior, delta, strict=True))
            inherited |= bool(sum(prior) and sum(delta))
        uses = int(basis[-1])
        if uses and not inherited:
            raise ValueError('reuse without evidence')
        count += uses
    if not count:
        raise ValueError('continuation never consumed prior pricing evidence')
    return count


def placements(part, formats, *, matched=None):
    # Final readout has its own row reducer. Every placement reported here
    # is within a single FORMAT, including kernel and team synchronization.
    totals = {int(f): (int(n), int(t)) for f, n, t in re.findall(
        r'^FORMAT (\d+) rows \d+ blocks (\d+) ticks (\d+)$', part, re.M)}
    observed = {}
    for row in re.findall(r'^PLACEMENT format (\d+) shared (\d+) direct (\d+) ticks (\d+) indexed (\d+) ticks (\d+) bindings (\d+) ticks (\d+) built (\d+) ticks (\d+)$', part, re.M):
        fmt, mode, direct, dt, indexed, it, bindings, bt, built, ct = map(int, row)
        if ((fmt, mode) in observed or (not direct and dt) or (not indexed and it)
                or bool(indexed) != bool(bindings) or not built <= bindings <= indexed
                or (not bindings and bt) or (not built and ct)):
            raise ValueError(('unaccounted placement', row))
        observed[fmt, mode] = dict(direct=direct, directTicks=dt, indexed=indexed, indexedTicks=it,
                                   bindings=bindings, bindingTicks=bt, built=built, buildTicks=ct)
    if set(observed) != {(fmt, mode) for fmt in formats for mode in (0, 1)}:
        raise ValueError('missing or foreign placement format')
    result = {}
    for fmt in formats:
        v = {k: observed[fmt, 0][k]+observed[fmt, 1][k] for k in observed[fmt, 0]}
        blocks, elapsed = totals.get(fmt, (0, 0))
        covered = v['direct'] + v['indexed']
        timed = v['directTicks'] + v['indexedTicks']
        if matched is not None:
            if covered != matched[fmt]:
                raise ValueError(('different projection work',fmt,v))
        elif covered > blocks or timed > elapsed or (covered == blocks and timed != elapsed):
            raise ValueError(('foreign format work', fmt, v))
        result[fmt] = v
    return result


def projection_blocks(part, methods, selected):
    rows = re.findall(r'^FORMAT (\d+) rows \d+ blocks (\d+) ticks \d+$', part, re.M)
    return sum(int(blocks) for key, blocks in rows if methods[int(key)] in selected)


def validate_delivery(maximum, required, extents, pipelined, workers, reads, verified):
    if (not maximum or reads != required or not extents <= reads <= verified
            or bool(extents) != bool(verified) or verified > reads * maximum
            or bool(pipelined) != (reads > extents)
            or pipelined > min(extents, reads - extents)
            or verified < extents + (reads - extents) * maximum
            or workers > verified - extents or (workers and not pipelined)):
        raise ValueError('inconsistent verified delivery')


def validate_schedule(part, reads, verified):
    schedule, = re.findall(
        r'^SCHEDULE waves (\d+) reads (\d+) pages (\d+) submissions (\d+)$', part, re.M)
    waves, grouped, pages, submissions = map(int, schedule)
    if (not waves <= grouped <= reads or not grouped <= pages <= verified
            or submissions != reads-grouped+waves or bool(waves) != bool(grouped)
            or bool(grouped) != bool(pages)):
        raise ValueError(('inconsistent queue settlement', schedule, reads, verified))


def check_delivery_contract():
    # Synthetic devices exercise boundaries that the current QEMU descriptor
    # may never reach. These fixtures do not set the guest transfer size.
    validate_delivery(1, 0, 0, 0, 0, 0, 0)
    validate_delivery(4, 2, 2, 0, 0, 2, 8)
    validate_delivery(4, 3, 1, 1, 5, 3, 9)
    for plan in [(4, 2, 1, 1, 1, 2, 4), (4, 1, 1, 0, 0, 1, 5),
                 (4, 3, 1, 1, 0, 2, 9), (4, 1, 1, 0, 1, 1, 4)]:
        try:
            validate_delivery(*plan)
        except ValueError:
            continue
        raise AssertionError(('invalid delivery accepted',plan))


def validate(trace, *, archive=None):
    check_delivery_contract()
    methods, affine_methods = verify_projection(trace, archive=archive)
    # Before binding-time lowering, the first request visited every ROM
    # page. Whole immutable views now settle before input. Reconstruct the
    # union and the projection subset from SSA, including shared boundaries.
    path = (archive or ROOT/'system')/'decoder.json'
    execution = json.loads(path.read_bytes())['admission']['prismModel']['facets']['desiredState']['execution']
    cover = None
    if 'readiness' in execution:
        cover = json.loads(subprocess.check_output(
            ['node', 'tests/bindings.mjs', '--coverage', path.resolve()], cwd=ROOT))
        receipt, = re.findall(r'^BINDINGS active (\d+) guarded (\d+) source_bytes (\d+) view_bytes (\d+) owned_bytes (\d+) fills 0 io 0 verify 0 ticks \d+$', trace, re.M)
        if list(map(int, receipt)) != [cover[key] for key in ('active','guarded','bytes','views','owned')]:
            raise ValueError('invalid activation coverage')
    if 'DONE requests 11 state Cold' not in trace or 'FAIL' in trace or 'REJECT' in trace:
        raise ValueError('incomplete ownership run')
    parts = re.split(r'^CONTINUATION reused ', trace, flags=re.M)[1:]
    if len(parts) != 9 or trace.count('\nRESET\n') != 2:
        raise ValueError('missing completion or reset')
    workers = [int(v) for v in re.findall(r'^TEAM joined (\d+) ',trace,re.M)]
    offline, = re.findall(r'^TEAM offline (\d+)$',trace,re.M)
    if len(workers)!=11 or int(offline)!=max(workers)-1:
        raise ValueError('provider did not settle all engaged workers exactly once')
    rows = []
    for part in parts:
        match = re.match(r'(\d+) added (\d+)', part)
        reused, added = map(int, match.groups())
        prediction, = re.findall(r'^prediction (.+)$', part, re.M)
        if int(prediction.split()[0]) + 1 != reused + added:
            raise ValueError('invalid prediction position')
        size, = re.findall(r' scores (\d+) blake3:',prediction)
        reduced, = re.findall(r'^REDUCTION scores (\d+) ticks (\d+)$',part,re.M)
        scores, ticks = map(int,reduced)
        if scores not in (0,int(size)) or (not added and (ticks or scores)) or (not reused and scores!=int(size)):
            raise ValueError(('invalid vocabulary product',prediction,reduced))
        position = reused
        for start, end in re.findall(r'^frontier (\d+)\.\.(\d+)', part, re.M):
            if int(start) != position or int(end) <= position:
                raise ValueError('replayed or skipped a position')
            position = int(end)
        if position != reused + added:
            raise ValueError('invalid continuation boundary')
        rows.append((reused, added, prediction))
    # Comparing a replay with its source alone misses a consistent error
    # on every path. Also bind each full prediction to the previous build.
    reference = json.loads((ROOT/'checks/continuity.json').read_text())
    image, = re.findall(r'^image (\S+) ', trace, re.M)
    if image != reference['image'] or [r[2] for r in rows] != reference['predictions']:
        raise ValueError('score regression against ' + reference['revision'])
    n, m = rows[0][1], rows[6][1]
    if not m > n > 0 or [r[:2] for r in rows] != [
        (0,n), (n,0), (n-1,1), (0,rows[3][1]), (n,0), (n,m-n), (0,m), (n-1,1), (0,n)
    ]:
        raise ValueError('unexpected reuse across a different history or reset')
    if len({rows[i][2] for i in (0, 1, 4, 7, 8)}) != 1 or rows[5][2] != rows[6][2]:
        raise ValueError('full score digest, token or output piece changed')
    frames_per_position = None
    rows_per_position = None
    # A single new position has no shared consumers. Infer the dictionary
    # geometry from its block receipt, then reconcile all other requests.
    def grid(part):
        record, = re.findall(r'^GRID direct_groups (\d+) shared_groups (\d+)$', part, re.M)
        blocks = projection_blocks(part, methods, {"Indexed", "Explicit"})
        return (*map(int, record), blocks)

    single, shared, blocks = grid(parts[2])
    if shared or not single or not blocks or single % blocks:
        raise ValueError('invalid single-consumer grid')
    groups_per_block = single // blocks
    placement = execution.get('equivalence', {}).get('substitutions', {}).get('algebra')
    if placement and 'scope' in placement:
        verify_history(parts, placement, trace)
    geometry = None
    for i,part in enumerate(parts):
        stats, = re.findall(
            r'^PARTIAL built_blocks (\d+) shared_blocks (\d+) terms (\d+) uses (\d+) bytes (\d+) bind_ticks (\d+)$',
            part, re.M)
        built, reused_blocks, terms, uses, size, ticks = map(int, stats)
        if built:
            # Only compatible affine projections can read these products.
            # Prove actual reuse from the number of reads and domain size.
            groups, = re.findall(r'^BASIS group_blocks (\d+) ', part, re.M)
            affine = projection_blocks(part, methods, affine_methods)
            # A single projection can have many rows. The older receipt
            # guaranteed two bindings per construction. For support-based
            # admission count ordered row uses against the affine domain.
            cohort = 'equivalence' in execution and 'cohort' in execution['equivalence']['substitutions']
            if ((not cohort and reused_blocks < built) or built > int(groups) or not ticks
                    or built + reused_blocks > uses // groups_per_block
                    or not 0 < terms < uses <= affine * groups_per_block
                    or uses % groups_per_block or terms % built or size % terms or not size):
                raise ValueError(('invalid partial work', i, stats))
            layout = terms // built, size // terms
            if geometry is None:
                geometry = layout
            if geometry != layout:
                raise ValueError(('inconsistent partial geometry',i,stats))
        elif any(map(int, stats)) or i == 0:
            raise ValueError(('missing partial products',i,stats))
        law = execution.get('equivalence', {}).get('substitutions', {}).get('algebra')
        if law:
            observed = placements(part, law['contract']['formats'])
            if (sum(v['indexed'] for v in observed.values()) * groups_per_block != uses
                    or sum(v['bindings'] for v in observed.values()) != built + reused_blocks
                    or sum(v['built'] for v in observed.values()) != built
                    or sum(v['bindingTicks']+v['buildTicks'] for v in observed.values()) != ticks):
                raise ValueError(('unsettled placement', i, observed))
        added = rows[i][1]
        direct, shared, blocks = grid(part)
        applied = blocks * groups_per_block
        # A shared group serves at least two and at most all new positions.
        if (bool(blocks) != bool(added) or not direct + 2 * shared <= applied <= direct + added * shared
                or (added == 1 and shared) or (i == 0 and not shared)):
            raise ValueError(('invalid grid work', i, direct, shared, applied))
        table, = re.findall(r'^TABLE source_bytes (\d+) borrowed_bytes (\d+) stitched_bytes (\d+)$', part, re.M)
        source, borrowed, stitched = map(int, table)
        if source != borrowed + stitched or bool(source) != bool(added) or (added and not borrowed):
            raise ValueError(('invalid table work', i, table))
        streamed, = re.findall(r'^CONTRACTIONS .* streamed_bytes (\d+) ', part, re.M)
        logical, = re.findall(r'^TRANSPORT logical (\d+) ', part, re.M)
        projected, = re.findall(r'^SHARING .* borrowed_bytes (\d+) stitched_bytes (\d+)$', part, re.M)
        if int(streamed) != sum(map(int, projected)) or int(logical) != source + int(streamed):
            raise ValueError(('unaccounted logical weight bytes', i, logical, streamed, projected, table))
        delivery, = re.findall(r'^DELIVERY extents (\d+) pipelined (\d+) worker_pages (\d+)$', part, re.M)
        extents, pipelined, workers = map(int, delivery)
        physical, = re.findall(r'^EXTENTS reads (\d+) verified (\d+) ', part, re.M)
        reads, verified = map(int, physical)
        fills, = re.findall(r'^TRANSPORT logical \d+ fills (\d+) ', part, re.M)
        integrity, = re.findall(r'^INTEGRITY sealed_pages (\d+) checked_pages (\d+)$', part, re.M)
        residency, = re.findall(r'^RESIDENCY shared_pages (\d+) shared_fills (\d+) ',part,re.M)
        capacity, copies = map(int, residency)
        sources, = re.findall(r'^SOURCE mapped_bytes (\d+) raw_bytes (\d+)$',part,re.M)
        mapped, raw = map(int, sources)
        sealed, checked = map(int, integrity)
        if cover and capacity != cover['mapped']:
            raise ValueError('incomplete activation and projection union')
        first = cover['projections'] if cover else capacity
        if (copies or sealed > capacity or checked != verified or (i == 0 and sealed != first)
                or bool(mapped) != bool(sealed) or mapped + raw != int(logical)
                or (i == 0 and not mapped) or (not added and (mapped or raw))):
            raise ValueError(('missing or duplicated integrity coverage', i, integrity, verified))
        # The descriptor width is a device property. Every extra transfer
        # must correspond to an admitted split of a disjoint extent.
        plan, = re.findall(r'^READ_PLAN max_pages (\d+) required_reads (\d+)$',part,re.M)
        maximum, required = map(int,plan)
        validate_delivery(maximum, required, extents, pipelined, workers, reads, verified)
        validate_schedule(part, reads, verified)
        if verified != int(fills) or (not added and verified):
            raise ValueError(('unaccounted transfer', i, delivery, physical))
        products, = re.findall(r'^PRODUCTS .* charge_bytes (\d+) ',part,re.M)
        retained, = re.findall(r'^RETAINED inputs (\d+) input_charge (\d+) result_charge (\d+)$',part,re.M)
        count, inputs, results = map(int,retained)
        if (int(products) != inputs + results or bool(count) != bool(inputs)
                or bool(count) != bool(results)):
            raise ValueError(('unaccounted resident products',i,products,retained))
        dependency, = re.findall(r'^DEPENDENCIES matched (\d+) reconstructed (\d+) detached (true|false) entries (\d+) bytes (\d+)', part, re.M)
        matched, rebuilt, detached, entries, charge = dependency
        expected = {2:n-1, 5:n, 7:n-1}.get(i,0)
        if (int(matched) != rows[i][0] or int(rebuilt) != expected
                or (detached == "true") != (i == 4) or min(int(entries), int(charge)) <= 0):
            raise ValueError(('wrong dependency resolution',i,dependency))
        record, = re.findall(r'^CORRECTIONS captured_rows (\d+) restored_rows (\d+) replay_ticks (\d+)', part, re.M)
        captured, restored, elapsed = map(int, record)
        if i == 0:
            rows_per_position, remainder = divmod(captured, n)
            if remainder or not rows_per_position:
                raise ValueError('missing or incomplete recurrent recording')
        if (restored != rows_per_position * expected or bool(elapsed) != bool(expected)
                or captured != rows_per_position * rows[i][1]):
            raise ValueError(('unexpected recurrent work', i, record))
        delta, = re.findall(r'^DELTA frames (\d+) heads (\d+) initial_rows (\d+) ticks (\d+)', part, re.M)
        frames, heads, initial, ticks = map(int, delta)
        work, = re.findall(r'^WORK rms_hyper_delta \[\d+, \d+, (\d+)\]', part, re.M)
        if i == 0:
            frames_per_position, remainder = divmod(frames, n)
            if remainder or not frames_per_position or not heads:
                raise ValueError('incomplete frame')
        if (int(work) != frames * heads or frames != frames_per_position * (rows[i][1] + expected)
                or initial != (rows_per_position if rows[i][0] == 0 else 0)
                or bool(ticks) != bool(frames)):
            raise ValueError(('inconsistent delta dispatch or zero origin', i, delta, work))
        if i in (0,6,8) and int(entries) != rows[i][1]:
            raise ValueError('retained another private path through reset')
    if any('WORK rms_hyper_delta [0, 0, 0]' not in parts[i] for i in (1,4)):
        raise ValueError('exact repeat replayed state transformations')
    transfers = re.findall(r'^OWNERSHIP heap_pages_returned (\d+) capacity_before (\d+) capacity_after (\d+)', trace, re.M)
    if len(transfers) != 11 or any(int(after)<int(before) for _,before,after in transfers):
        raise ValueError('invalid page handoff')
    print('Matched all scores on repeat, extension, reset and truncation. Reused',
          n, 'positions and advanced', m-n, 'on extension.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('--check-only', action='store_true')
    args = parser.parse_args()
    log = args.directory / 'board.log'
    if not args.check_only:
        prompt = (ROOT / 'checks/shared/raw.txt').read_text().strip()
        extended = prompt + (ROOT / 'checks/shared/vm.out').read_text().rstrip('\n')
        command = [sys.executable, '-B', str(args.directory / 'prism-board-chat.pyz'),
                   '--trace', '--ram', (ROOT / 'checks/ram.mib').read_text().strip(),
                   '--raw', '--tokens', '1', prompt, prompt, 'hi?', 'hey!',
                   prompt, extended, '/new', extended, prompt, '/new', prompt, '/quit']
        with log.open('xb') as stderr, log.with_suffix('.out').open('xb') as stdout:
            subprocess.run(command, stdout=stdout, stderr=stderr, check=True)
    validate(log.read_text())

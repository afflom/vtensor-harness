"""Verify continuation across different certified projection realizations."""
from copy import deepcopy
import hashlib
import json
import mmap
from pathlib import Path
import re
import shutil
import subprocess
import sys

from handoff import inspect, compare, need, aligned, FOOTER
from costs import account
from settlement import account as placement


def read(path):
    return json.loads(path.read_bytes())


def trace(path, key):
    value, = re.findall('^'+key+r' (\S+)', path.read_text(), re.M)
    return value


def index(root):
    proof = read(root/'continuation.json')['witness']
    return {v['contract'].removeprefix('blake3:'):proof['normal'].removeprefix('blake3:')
            for v in proof['members']}


def retained(work):
    # Inspect only the fixture files, after inspect() verified their roots.
    # The directory itself is replaceable. Every preceding byte is retained.
    hashes = {}
    for name in ('chat','control','next/restored'):
        with (work/(name+'.ctx')).open('rb') as file, mmap.mmap(file.fileno(),0,access=mmap.ACCESS_READ) as disk:
            offset = FOOTER.unpack(disk[-FOOTER.size:])[1]
            if name=='chat':
                extent = offset
            need(offset>=extent,'retired history')
            hashes[name] = hashlib.sha256(memoryview(disk)[:extent]).hexdigest()
    return dict(bytes=extent,sha256=hashes)


def verify(root, record):
    reader = root/'candidate.log'
    relation = index(root)
    source, control, successor = record['evaluations']
    prefix = record['retained']
    hashes = prefix['sha256']
    need(set(hashes)=={'chat','control','next/restored'} and len(set(hashes.values()))==1 and
         re.fullmatch('[a-f0-9]{64}',hashes['chat']),'changed predecessor bytes')
    need(prefix['bytes']==int(trace(root/'transfer/chat.log','CHECKPOINT')),'wrong retained extent')
    key = source['contract']
    target = successor['contract']
    need(key != target and key == control['contract'], 'expected a different admitted representation')
    need(key in relation and relation[key] == target == relation[target], 'wrong equivalence class')
    need(record['predecessor'] == key, 'different read authority')
    for field, event in [('firmware','firmware'),('decoder','DECODER'),('surface','SURFACE'),('contract','CONTRACT')]:
        need(trace(reader,event) == successor[field], 'unbound successor '+field)
    rejected = record['refusal']
    need(rejected['contract'] not in relation and rejected['reader'] == successor['firmware']
         and rejected['before'] == rejected['after'] and not rejected['ready']
         and rejected['reason'] == 'different model contract', 'invalid negative observation')
    foreign = root/'transfer/foreign.log'
    denied = root/'transfer/denied.log'
    need(trace(foreign,'CONTRACT') == rejected['contract'] and
         trace(denied,'firmware') == rejected['reader'] and
         trace(denied,'CONTRACT') == target, 'different negative trial')
    refusal = denied.read_text()
    need(re.findall(r'^FAIL (.*)$',refusal,re.M)==[rejected['reason']] and
         not re.search(r'^(READY|PREDECESSOR|PRODUCER|TURN|RESUMED|CHECKPOINT) ',refusal,re.M),
         'late or unrelated refusal')
    for row in record['evaluations']:
        need(row['reused']>0 and row['added']>0 and row['positions']==row['reused']+row['added'],
             'wrong progress')
    compare([{**r, 'contract':relation[r['contract']]} for r in record['evaluations']])


def evidence(root, work):
    # Publish only the controlled fixture events used by offline replay.
    # In particular no launcher metadata, session paths or private files.
    events = {'firmware','SEALED','ACQUISITION','image','TEAM','READY','FAIL','DECODER','SURFACE','CONTRACT','PREDECESSOR','PRODUCER','RESUMED',
              'TURN','frontier','first_seconds','prediction','TIME','TRANSPORT','SOURCE',
              'TABLE','CONTRACTIONS','DELTA','STREAM','SHARING','INTEGRITY','EXTENTS',
              'HISTORY','PHYSICAL','ATTACH','BOOT','PARTITION','OWNERSHIP','RESIDENCY',
              'REDUCTION','SETTLED','DONE','CHECKPOINT'}
    dest = root/'transfer'
    dest.mkdir()
    for tag in ('chat','control','restored','foreign','denied'):
        folder = work/'next' if tag in ('restored','denied') else work
        lines = (folder/(tag+'.log')).read_text().splitlines()
        saved = [line for line in lines if line.partition(' ')[0] in events]
        (dest/(tag+'.log')).write_text('\n'.join(saved)+'\n')


def costs(root, record):
    mapping = read(root/'readiness.json')
    params = read(Path(__file__).resolve().parents[1]/'.local/operands.json')['parameters']
    stages = params['layers']-params['predictions']
    recurrent = sum(params['recurrent'][:stages])
    memory = read(Path(__file__).resolve().parents[1]/'system/board.json')['admission']['prismModel']
    origin = memory['facets']['desiredState']['execution']['memory']['ram']
    demands = []
    saved = None
    for tag,row in zip(('chat','control','restored'),record['evaluations'],strict=True):
        path = root/'transfer'/(tag+'.log')
        text = path.read_text()
        for key,event in [('firmware','firmware'),('surface','SURFACE'),('contract','CONTRACT'),('decoder','DECODER')]:
            need(trace(path,event)==row[key],'wrong measured '+key)
        need(trace(path,'image')==row['model'] and
             re.findall(r'^PHYSICAL (.*)$',text,re.M)==[row['provider']] and
             re.findall(r'^TEAM cpus (\d+) ',text,re.M)==[str(row['cpus'])], 'changed provider')
        if tag=='restored':
            need(trace(path,'PREDECESSOR')==record['predecessor'],'substituted predecessor')
        if tag!='chat':
            need(trace(path,'RESUMED')==str(row['reused']),'different recovered frontier')
            need(trace(path,'PRODUCER')==row['restored'],'substituted producer')
        def one(pattern):
            item, = re.findall('^'+pattern+'$',text,re.M)
            return item
        before, added = map(int,one(r'TURN reused (\d+) added (\d+) budget 1'))
        need(before==row['reused'] and added==row['added'],'turn binding')
        cursor = before
        for a,b,n in re.findall(r'^frontier (\d+)\.\.(\d+) stages (\d+) ', text, re.M):
            need(int(a)==cursor<int(b) and int(n)==stages,'changed causal frontier')
            cursor = int(b)
        need(cursor==before+added,'incomplete causal coverage')
        pos, token, size, digest, content = one(r'prediction (\d+) token (\d+) scores (\d+) (blake3:\w+) bytes (\[.*\])')
        need(int(pos)+1==cursor and int(token)==row['token'] and int(size)==row['scores']
             and digest==row['scoreDigest'] and bytes(json.loads(content))+b'\n'==row['visible'].encode(),
             'prediction substitution')
        need(float(trace(path,'first_seconds'))==row['firstSeconds'],'unbound response duration')
        offset,length,_ = one(r'CHECKPOINT (\d+) (\d+) ([0-9a-f]+)')
        received,sent,end = map(int,one(r'HISTORY reads \d+ writes \d+ received (\d+) sent (\d+) end (\d+)'))
        need(int(length)>0 and end==int(offset)+aligned(int(length)),'unbound history address')
        need(received==row['receivedBytes'] and sent>0,'unbound restoration volume')
        if tag=='chat':
            need(received==0 and end==sent,'unaccounted initial history')
            saved = int(offset)
        else:
            # The old directory retires at its offset in each staged copy.
            # Deferred groups need only be read if actually consumed.
            need(end==saved+sent and int(offset)>=saved,'unaccounted successor extent')
        need(one(r'DONE requests (\d+) state Cold')=='1','unsettled request')
        frames,heads,initial,ticks = map(int,one(r'DELTA frames (\d+) heads (\d+) initial_rows (\d+) ticks (\d+)'))
        need(frames==added*recurrent and heads==params['heads'] and initial==0 and ticks>0,
             'unaccounted recurrent frames')
        work = account(text,mapping['pageBytes'])
        grant, = placement(text,mapping,origin)
        demands.append(work)
        print(tag,frames,'new frames',work['evaluated'],'products',work['verifiedFillBytes'],
              'verified bytes',grant['assigned'],'bytes assigned')
    for key in ('evaluated','prepared','avoidedPreparations','logicalBytes','mappedViewBytes','verifiedFillBytes'):
        need(demands[1][key]==demands[2][key],'changed continuation work '+key)


def run(root, writer, recipient, unrelated, work):
    work.mkdir()
    other = work/'next'
    other.mkdir()
    ram = str(read(root/'result.json')['candidate']['privateBytes'] >> 20)
    def launch(exe, folder, name, request, *, expect=True):
        command = [sys.executable, '-B', exe, '--trace','--ram',ram,
                   '--session',folder/(name+'.ctx'),'--tokens','1',*request,'/quit']
        with (folder/(name+'.log')).open('wb') as err, (folder/(name+'.out')).open('wb') as out:
            result = subprocess.run(command, stdout=out, stderr=err)
        need((result.returncode==0)==expect, 'unexpected launch outcome '+name)
        print(name, 'settled' if expect else 'refused', flush=True)

    launch(writer,work,'chat',['hi'])
    shutil.copyfile(work/'chat.ctx',other/'restored.ctx')
    shutil.copyfile(work/'chat.ctx',work/'control.ctx')
    launch(recipient,other,'restored',['ok'])
    launch(writer,work,'control',['ok'])
    observations = [inspect(folder,name,representative=index(root))
                    for folder,name in [(work,'chat'),(work,'control'),(other,'restored')]]
    key = trace(other/'restored.log','PREDECESSOR')
    launch(unrelated,work,'foreign',['/new'])
    slot = other/'denied.ctx'
    shutil.copyfile(work/'foreign.ctx',slot)
    def digest():
        with slot.open('rb') as stream:
            return hashlib.file_digest(stream,'sha256').hexdigest()
    before = digest()
    launch(recipient,other,'denied',[],expect=False)
    lines = (other/'denied.log').read_text()
    need(re.search('^FAIL .*different model contract$',lines,re.M) and
         not re.search('^(PRODUCER|TURN|RESUMED) ',lines,re.M),'late or unrelated failure')
    refusal = dict(contract=trace(work/'foreign.log','CONTRACT'),before=before,after=digest(),
                   reader=trace(other/'denied.log','firmware'),ready='READY Ready' in lines,
                   reason='different model contract')
    return dict(evaluations=observations,predecessor=key,refusal=refusal,retained=retained(work))


def provenance(root, folders):
    record = read(root/'transfer.json')
    source,control,successor = record['evaluations']
    for row in (source,control,successor):
        linked = folders[row['firmware']]
        log = linked/'candidate.log'
        for field,event in [('decoder','DECODER'),('contract','CONTRACT'),('surface','SURFACE'),('model','image')]:
            need(trace(log,event) == row[field], 'foreign activation '+event)
        member, = [v for v in read(root/'continuation.json')['witness']['members']
                   if v['contract']=='blake3:'+row['contract']]
        if 'prior' in member:
            archived = read(linked/'continuation.json')
            need(archived['continuation']==member['contract'],'unbound placement predecessor')
            if 'platform' in member:
                need(member['platform']==archived['artifacts']['.local/system/platform.rs']==
                     read(linked/'planning.json')['artifacts']['platform']['address'],
                     'unverified platform program')
            spec = root/'decoder.json'
            if not spec.exists():
                spec = Path(__file__).resolve().parents[1]/'system/decoder.json'
            app = read(spec)['admission']['prismModel']['facets']['desiredState']['execution']
            placement_rule = app['equivalence']['substitutions']['placement']
            actual = archived['artifacts'].copy()
            columns = archived['witness'].get('columns')
            if columns or '.local/system/coordinates.rs' in actual:
                need(columns==app['equivalence']['substitutions']['coordinates'] and
                     columns['adapter']=='src/arena.rs' and columns['unit']=='.local/system/coordinates.rs' and
                     actual.pop(columns['unit'])==columns['projection']==
                     read(linked/'planning.json')['artifacts']['coordinates']['address'] and
                     actual[columns['adapter']]==columns['current'],'unbound directory coordinates')
                actual[columns['adapter']]=columns['prior']
            files = placement_rule['inputs' if member['prior'] else 'linked']
            need(set(files)=={'src/arena.rs','.local/system/costs.rs'} and
                 all(actual[name]==digest for name,digest in files.items()),'wrong physical placement')
            need(actual['.local/system/costs.rs']==read(linked/'planning.json')['artifacts']['costs']['address'],
                 'unbound cost program')
        if 'dictionary' in member:
            need(member['dictionary']==read(linked/'planning.json')['artifacts']['integer']['address'],
                 'predecessor did not execute the admitted dictionary program')
        need(member['projection'] == read(linked/'residues.json')['program'],
             'predecessor did not execute the admitted projection')
        need(read(linked/'planning.json')['artifacts']['residues']['address'] == member['projection'],
             'predecessor binding mismatch')
    for name in ('foreign','denied'):
        trial = root/'transfer'/(name+'.log')
        archived = folders[trace(trial,'firmware')]/'candidate.log'
        for key in ('DECODER','CONTRACT','SURFACE','image'):
            need(trace(trial,key)==trace(archived,key),'unbound negative control '+key)


def check(root):
    record = read(root/'transfer.json')
    verify(root,record)
    costs(root,record)
    for path in [('retained','sha256','control'), ('predecessor',), ('evaluations',0,'contract'), ('evaluations',1,'scoreDigest'),
                 ('evaluations',2,'restored'), ('evaluations',2,'positions'),
                 ('evaluations',2,'successorSha256'), ('refusal','after'), ('refusal','ready')]:
        edited = deepcopy(record)
        node = edited
        for key in path[:-1]:
            node = node[key]
        node[path[-1]] = 'altered'
        try:
            verify(root,edited)
        except ValueError:
            continue
        raise ValueError(('accepted altered transfer',path))
    print('Verified distinct contract restoration, causal progress, refusal and successor evidence')


if __name__=='__main__':
    root, *args = map(Path, sys.argv[1:])
    if args:
        receipt = run(root,*args)
        evidence(root,args[-1])
        verify(root,receipt)
        with (root/'transfer.json').open('x') as file:
            json.dump(receipt,file,indent=2)
            file.write('\n')
    check(root)

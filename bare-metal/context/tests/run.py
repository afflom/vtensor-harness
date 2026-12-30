"""Run direct-vs-SDK float-bit checks in the x86-64 provider."""
from pathlib import Path
from tempfile import TemporaryDirectory
import hashlib,json,os,struct,subprocess,sys
base=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(base/'system'))
from media import Image

deps=base/'target/release/deps'
with TemporaryDirectory() as temp:
    temp=Path(temp)
    cases=temp/'rows'
    tables=temp/'tables'
    graph=json.loads((base/'.local/system/graph.json').read_text())
    leaves=(base/'.local/system/image.pages').read_bytes()
    with Image(sys.argv[1],(base/'checks/volume.sha256').read_text().strip()) as vol,cases.open('wb') as data,tables.open('wb') as table:
        page=vol.info['page']
        at=vol.info['leaves']
        if vol.elf[at:at+len(leaves)]!=leaves:raise ValueError('different digest table')
        widths=[]
        for a,n,f,w,r,c,pitch in graph['bindings'].values():
            if f in (0,1,20,30,41):target=table
            elif f in (8,12,13,14,18,21):target=data
            else:raise ValueError(("no independent format oracle",f))
            stride=n//(r*c)
            if target is data:widths.append(w)
            for off in sorted({a,a+(c-1)*pitch+(r-1)*stride}):
                start=off//page
                length=(off+stride-1)//page+1-start
                raw=os.pread(vol.fd,length*page,vol.base+start*page)
                for j in range(length):
                    if hashlib.sha256(raw[j*page:(j+1)*page]).digest()!=leaves[(start+j)*32:(start+j+1)*32]:
                        raise ValueError('bad coefficient page')
                target.write(struct.pack('<III',f,w,stride))
                target.write(raw[off%page:off%page+stride])
    width=temp/'width.rs'
    width.write_text(str(max(widths)))
    print(len(widths),'tensors, signed row fixture SHA256',hashlib.sha256(cases.read_bytes()).hexdigest(),flush=True)
    lib,=deps.glob('libprism_products-*.rlib')
    libm,=deps.glob('liblibm-*.rlib')
    half,=deps.glob('libhalf-*.rlib')
    exe=temp/'exact.elf'
    oracle=temp/'reference.rs'
    oracle.write_bytes(subprocess.check_output(['node','tests/packet-reference.mjs'],cwd=base))
    trials=temp/'precision.rs'
    trials.write_bytes(subprocess.check_output(['node','tests/precision.mjs'],cwd=base))
    env=dict(os.environ,PRECISION_TRIALS=str(trials),PACKET_ORACLE=str(oracle),TABLE_CASES=str(tables),PACKED_CASES=str(cases),PACKED_WIDTH=str(width))
    cmd=['rustc','--edition=2021','-Cpanic=abort','-Copt-level=3','-Clto','-Ctarget-cpu=native','-L','dependency='+str(deps),'--extern','libm='+str(libm),'--extern','half='+str(half),'--extern','prism_products='+str(lib),'tests/exact.rs','-o',exe]
    subprocess.run(cmd,cwd=base,env=env,check=True)
    subprocess.run([exe],check=True)
    # Replay real encoded operands through every admitted carrier, including
    # typed row consumers. Private copies isolate these tests from the linker.
    variants=json.loads(subprocess.check_output(['node','tests/carriers.mjs'],cwd=base))
    sandbox=temp/'carriers'
    for folder in ('src','tests','.local','.local/system','.local/products'):
        dest=sandbox/folder
        dest.mkdir(parents=True,exist_ok=True)
        for path in (base/folder).glob('*.rs'):
            (dest/path.name).write_bytes(path.read_bytes())
    for carrier,files in variants.items():
        if all((base/'.local/system'/(name+'.rs')).read_text()==source for name,source in files.items()):
            continue
        for name,source in files.items():
            (sandbox/'.local/system'/(name+'.rs')).write_text(source)
        print('Checking ordered row consumers with',carrier,flush=True)
        subprocess.run(cmd,cwd=sandbox,env=env,check=True)
        subprocess.run([exe],check=True)

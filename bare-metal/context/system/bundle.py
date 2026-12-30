"""Package the runner sources, compiled inputs and checked transcripts."""
import hashlib, json, shutil, subprocess, sys, tempfile, zipfile
from pathlib import Path
root=Path(__file__).resolve().parents[1]
checks=root/'checks'
out=Path(sys.argv[1]).resolve()
out.mkdir(exist_ok=True)
items=[root.parent/'src/boot.rs',root.parent/'RUNTIME.md',root.parent/'inputs/products/lifecycle.rs']
items.extend(root/name for name in 'Cargo.toml Cargo.lock lean-toolchain README.md checkpoint.json inputs.py index.py virt.ld'.split())
items.extend(root/'system'/name for name in 'boot.py immutable.py topology.py model.py volume.py __main__.py upgrade.py media.py template.py lexicon.mjs prepare.py fresh.sh package.sh prefix.sh build.sh direct.sh release.sh accept.sh shared.sh laws.sh emit.py emit.mjs contract.mjs projections.mjs operators.mjs workloads.mjs link.mjs plan.py audit.py console.json numerical-host.patch capture.patch bundle.py report.py'.split())
for dirname in ('src','examples','tests','checks','checks/shared','.local/system'):
    items.extend(p for p in (root/dirname).iterdir() if p.is_file())
items.extend(root/'.local'/name for name in list(json.loads((checks/'generated.json').read_text()))+'root operands.json 0.pages 1.pages prefix.bin prefix.rs'.split())
archive=out/'source.zip'
with zipfile.ZipFile(archive,'x',zipfile.ZIP_DEFLATED,compresslevel=3) as z:
    manifest=[]
    for p in sorted(set(items)):
        name=p.relative_to(root.parent).as_posix()
        data=p.read_bytes()
        manifest.append(hashlib.sha256(data).hexdigest()+'  '+name)
        z.writestr('prism-board/'+name,data)
    z.writestr('prism-board/SHA256SUMS','\n'.join(manifest)+'\n')
with tempfile.TemporaryDirectory() as tmp:
    with zipfile.ZipFile(archive) as z:
        z.extractall(tmp)
    d=Path(tmp)/'prism-board'
    subprocess.run(['sha256sum','--quiet','-c','SHA256SUMS'],cwd=d,check=True)
    subprocess.run([sys.executable,'-B','inputs.py'],cwd=d/'context',check=True)
    result=subprocess.check_output([sys.executable,"-B","tests/verify.py"],cwd=d/"context")
    if result!=(checks/"verification.json").read_bytes():raise ValueError("guest receipt changed")
    receipt=subprocess.check_output([sys.executable,'-B','tests/exchange.py'],cwd=d/'context')
    if receipt!=(checks/'exchange.json').read_bytes():raise ValueError('receipt changed')
    sharing=subprocess.check_output([sys.executable,'-B','tests/sharing.py'],cwd=d/'context')
    if sharing!=(checks/'shared/results.json').read_bytes():raise ValueError('sharing receipt changed')
for item in (checks/'shared').iterdir():
    if item.is_file():
        shutil.copyfile(item,out/item.name)
shutil.copyfile(checks/'turns.txt',out/'turns.txt')
shutil.copyfile(root/'README.md',out/'README.md')
print(archive,archive.stat().st_size,len(manifest),'files verified')

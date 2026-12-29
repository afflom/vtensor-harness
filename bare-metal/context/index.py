"""Build authenticated page directories while checking both local GGUF shards."""
import hashlib, json, os, struct, tempfile
from pathlib import Path
from urllib.parse import urlsplit
here=Path(__file__).resolve().parent
out=here/'.local'
harness=Path(os.environ.get('HARNESS',here.parent.parent)).resolve()
manifest=json.loads((here/'checkpoint.json').read_text())
base=Path(os.environ.get('PRISM_SHARDS',Path.home()/'.local/share/prism'/manifest['root'].replace(':','-')))
# One virtual disk transfer is a power-of-two multiple of the sector size.
PAGE=1<<16
def files():
    return [base/Path(urlsplit(s['url']).path).name for s in manifest['shards']]
def build():
    out.mkdir(exist_ok=True)
    for i,(file,shard) in enumerate(zip(files(),manifest['shards'],strict=True)):
        path=out/f'{i}.pages'
        digest=hashlib.sha256()
        with file.open('rb') as src, tempfile.NamedTemporaryFile(dir=out,delete=False) as tmp:
            if os.fstat(src.fileno()).st_size != shard["bytes"]:
                Path(tmp.name).unlink()
                raise ValueError("size mismatch for "+file.name)
            for page in iter(lambda:src.read(PAGE),b''):
                digest.update(page)
                tmp.write(hashlib.sha256(page).digest())
        if digest.hexdigest()!=shard['sha256']:
            Path(tmp.name).unlink()
            raise ValueError('wrong shard '+str(i))
        Path(tmp.name).replace(path)
        print('verified',file.name,shard['bytes'],flush=True)
    (out/'root').write_text(manifest['root'])
if __name__=='__main__':build()

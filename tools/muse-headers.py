"""Import metadata only. Read neither learned values nor remote model code."""
import json
import sys
from hashlib import sha256
from urllib.request import Request, urlopen

repo, revision = sys.argv[1:]
base = "https://huggingface.co/"
model = base + repo + "/resolve/" + revision + "/"

def read(url, span=None):
    headers = {}
    if span:
        start, end, size = span
        assert 0 <= start < end <= size
        headers["Range"] = f"bytes={start}-{end-1}"
    with urlopen(Request(url, headers=headers),timeout=45) as r:
        if not span:
            return r.read()
        if r.status != 206 or r.headers["Content-Range"] != f"bytes {start}-{end-1}/{size}":
            raise ValueError("Server did not return the requested header")
        data = r.read(end-start)
        if len(data) != end-start:
            raise ValueError("Truncated metadata")
        return data

tree = {e["path"]: e for e in json.loads(read(base+"api/models/"+repo+"/tree/"+revision))}
config = read(model+"config.json")
index = read(model+"model.safetensors.index.json")
expected = json.loads(index)["weight_map"]
files = []
for name in sorted(set(expected.values())):
    shard = tree[name]
    size = shard["size"]
    prefix = read(model+name, (0,8,size))
    end = len(prefix)+int.from_bytes(prefix,"little")
    header = read(model+name+"?download=true",(len(prefix),end,size))
    tensors = json.loads(header)
    tensors.pop("__metadata__",None)
    if set(tensors) != {key for key,path in expected.items() if path == name}:
        raise ValueError("Tensor inventory differs from index")
    files.append(dict(name=name, size=size, sha256=shard["lfs"]["oid"],
                      headerBytes=end, headerSha256=sha256(prefix+header).hexdigest(), tensors=tensors))
    print(name, len(tensors), file=sys.stderr)
print(json.dumps(dict(repo=repo,revision=revision,config=json.loads(config),
                      configSha256=sha256(config).hexdigest(),indexSha256=sha256(index).hexdigest(),files=files),
                 separators=(",",":")))

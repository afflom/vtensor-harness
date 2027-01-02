"""Export a pinned layout and just the non-operand prefixes for the browser linker.
Run from the harness root with the bare-metal context that built this volume.
"""
import hashlib
import json
from pathlib import Path
import sys
from urllib.parse import urlsplit


def export(context, volume, target):
    sys.path.insert(0, str(context / 'system'))
    from media import Image, sha, exact
    model = json.loads(Path('prism/qwen.json').read_bytes())
    table = (context / 'image/layout.json').read_bytes()
    graph = json.loads(table)
    shards = model['shards']
    if graph['sources'] != [s['sha256'] for s in shards]:
        raise ValueError('different model')
    with Image(volume) as image:
        info = image.info
        if image.split or info['layout'] != sha(table):
            raise ValueError('unbound layout')
        descriptor = dict(root=model['root'], size=image.size, start=image.base,
                          bytes=info['length'], layout=info['layout'], operands=info['operands'])
        for index, shard in enumerate(shards):
            spans = sorted((off, pos, length) for pos, source, off, length in graph['regions']
                           if source == index)
            cursor = spans[0][0]
            filename = Path(urlsplit(shard['url']).path).name
            with (target / filename).open('rb', buffering=0) as source:
                header = source.read(cursor)
            if len(header) != cursor:
                raise ValueError('short header')
            digest = hashlib.sha256(header)
            yield header
            for off, pos, length in spans:
                if off != cursor or pos < 0 or length <= 0 or pos + length > descriptor['bytes']:
                    raise ValueError('invalid operand map')
                cursor += length
                while length:
                    size = min(length, info['page'])
                    digest.update(exact(image.fd, image.base + pos, size))
                    pos += size
                    length -= size
            if cursor != shard['bytes'] or digest.hexdigest() != shard['sha256']:
                raise ValueError('reconstructed shard does not match the release')
    yield descriptor, table


if __name__ == '__main__':
    context, volume, target, destination = map(Path, sys.argv[1:])
    *headers, (descriptor, table) = export(context, volume, target)
    destination.mkdir()
    (destination / 'layout.json').write_bytes(table)
    (destination / 'headers.bin').write_bytes(b''.join(headers))
    (destination / 'volume.json').write_text(json.dumps(descriptor) + '\n')

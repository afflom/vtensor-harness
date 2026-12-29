"""Pin the exact numerical sources, generated vocabulary and physical page map."""
from index import here, out, json, hashlib


def validate():
    expected = json.loads((here / 'checks/generated.json').read_text())
    for i, digest in enumerate(json.loads((here / 'checks/pages.json').read_text())):
        expected[f'{i}.pages'] = digest
    for name, digest in expected.items():
        if hashlib.sha256((out / name).read_bytes()).hexdigest() != digest:
            raise ValueError(f'generated input differs from checked release: {name}')
    print('verified',len(expected),'compiled inputs')


if __name__ == '__main__':
    validate()

"""Build a private native control for the alternate prediction equations.

Use the two relevant declarations from the prepared model source. Rebuild
only the affected translation unit and link into a new directory. Installed
libraries, source files and the existing CMake build remain untouched.
"""
import json
from pathlib import Path
import shlex
import subprocess
import sys

alternate, destination = map(lambda s: Path(s).resolve(), sys.argv[1:])
destination.mkdir(mode=0o700)
native = Path('.local/build/native').resolve()
build = native / 'build'
original = native / 'llama.cpp/src/models/qwen4exp.cpp'
other = alternate / 'llama.cpp/src/models/qwen4exp.cpp'
source = original.read_text()
variant = other.read_text()


def between(text, start, end):
    if text.count(start) != 1:
        raise ValueError('Ambiguous prediction region')
    begin = text.index(start)
    return text[begin:text.index(end, begin)]


# The learned scale's rank, normalized dimensions and input columns
# form one contract. Keep the rest of the native reference unchanged.
for start, end in [
    ('        nextn.enorm ', '        nextn.hc_head_norm '),
    ('    ggml_tensor * h_norm = build_norm(', '    cb(res_hc, "mtp_eh_proj"'),
]:
    source = source.replace(between(source, start, end), between(variant, start, end))
patched = destination / original.name
patched.write_text(source)
commands = json.loads((build / 'compile_commands.json').read_text())
matches = []
for entry in commands:
    unit = Path(entry['file'])
    if unit == original or (unit.suffix == '.cxx' and 'Unity' in unit.parts and
                            str(original) in unit.read_text()):
        matches.append((entry, unit))
(entry, unit), = matches
args = shlex.split(entry['command'])
target = destination / 'control.o'
index = args.index('-o') + 1
before = (Path(entry['directory']) / args[index]).resolve()
args[index] = str(target)
if unit == original:
    replacement = patched
else:
    replacement = destination / unit.name
    replacement.write_text(unit.read_text().replace(str(original), str(patched)))
args[args.index(str(unit))] = str(replacement)
args.append('-I' + str(original.parent))
subprocess.run(args, cwd=entry['directory'], check=True)
work = build / 'src'
link = shlex.split((work / 'CMakeFiles/llama.dir/link.txt').read_text())
link = [s for s in link if not s.startswith('-Wl,--dependency-file=')]
idx, = [i for i, value in enumerate(link) if value.endswith('.o') and (work / value).resolve() == before]
link[idx] = str(target)
soname, = [s.split(',')[-1] for s in link if s.startswith('-Wl,-soname,')]
link[link.index('-o') + 1] = str(destination / soname)
subprocess.run(link, cwd=work, check=True)

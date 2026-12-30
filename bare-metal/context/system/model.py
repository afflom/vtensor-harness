"""Link a sealed frame transport and admitted computation to the bare-metal runtime, without a decoder or disk."""
import argparse
import hashlib
import json
import os
import signal
from pathlib import Path
import struct
import subprocess
import tempfile

from topology import machine, write_image

ROOT = Path(__file__).resolve().parents[1]
from board import RAM, PROFILE


def admitted_provider():
    # One release record binds the Console evidence to the offline SDK
    # projection. Do not re-open either input after checking its bytes.
    console = (ROOT/'system/console.json').read_bytes()
    projection = (ROOT.parent/'inputs/products/lifecycle.rs').read_bytes()
    pins = json.loads((ROOT/'checks/provider.json').read_text())
    sdk = json.loads((ROOT/'checks/generated.json').read_text())['products/lifecycle.rs']
    observed = dict(console=hashlib.sha256(console).hexdigest(),
                    lifecycle=hashlib.sha256(projection).hexdigest())
    if observed != {k:pins[k] for k in observed} or observed['lifecycle'] != sdk:
        raise ValueError('unbound Console or lifecycle projection')
    return console, projection


def build(source, output, *, observation=None, model=None):
    evidence, projection = admitted_provider()
    sysroot = ROOT.parent/'.local/sysroot'
    flags = ['--sysroot', str(sysroot)] if sysroot.exists() else []
    output = Path(output)
    if source.resolve() == output.resolve():
        raise ValueError('kernel source cannot be an output')
    with tempfile.TemporaryDirectory(dir=output.parent) as folder:
        candidate = Path(folder)/"image.elf"
        main = Path(folder)/'entry.rs'
        # Use Rust's module loader. Model files are trusted build inputs, never
        # accepted through the data channel of an executing instance.
        bindings = ''
        source = source.resolve()
        body = source.read_bytes()
        if observation is None:
            if hashlib.sha256(body).hexdigest() != PROFILE['notificationTest']:
                raise ValueError('missing workload admission')
        if model is not None and observation is None:
            raise ValueError('model requires an observation')
        harness = Path(os.environ.get('HARNESS', ROOT.parent.parent)).resolve()
        host = subprocess.check_output(['node', ROOT/'system/platform.mjs', harness], input=evidence)
        modules = json.loads(host)
        script = Path(folder)/'virt.ld'
        script.write_text(modules['script'])
        for name in ('platform', 'protocol'):
            (Path(folder)/(name+'.rs')).write_text(modules[name])
        if observation is not None:
            provider, workload, result = observation
            # Compile in the provider's real module context. Check the
            # source binding before publishing the completed ELF.
            contract = dict(console=evidence.decode(), source=projection.decode(),
                            kernel=hashlib.sha256(body).hexdigest())
            if model is not None:
                path, root = model
                contract['workload'] = dict(evidence=Path(path).read_text(), root=root)
            program = subprocess.check_output(
                ['node',ROOT/'system/link.mjs',harness,provider,workload,result],
                input=json.dumps(contract).encode(),stderr=subprocess.PIPE)
            (Path(folder)/'program.rs').write_bytes(program)
            bindings = 'include!("program.rs");'
        main.write_text('''#![no_std]
#![no_main]
extern crate alloc;
mod platform;
mod protocol;
include!(env!("PRISM_RUNTIME"));
#[path = "lifecycle.rs"] mod lifecycle;
''' + bindings + '''
include!(env!("PRISM_MODEL"));
#[no_mangle]
#[link_section = ".prism.config"]
pub static PRISM_CONFIG_SIZE: usize = App::CONFIG_BYTES;
''')
        (Path(folder)/'lifecycle.rs').write_bytes(projection)
        frozen = Path(folder)/'frame.rs'
        frozen.write_bytes(body)
        env = dict(os.environ, PRISM_RUNTIME=str(ROOT/'src/runtime.rs'), PRISM_MODEL=str(frozen))
        subprocess.run(['rustc', '--edition=2021', '--remap-path-prefix', folder+'=frame',
                        '--remap-path-prefix', str(ROOT)+'=context', '--target=aarch64-unknown-none', *flags,
                        '-Cpanic=abort', '-Copt-level=3', '-Clink-arg=--undefined=PRISM_CONFIG_SIZE', '-C', 'link-arg=-T'+str(script),
                        main, '-o', candidate], env=env, check=True)
        if observation is not None and source.read_bytes() != body:
            raise ValueError('provider source changed during linking')
        candidate.replace(output)


def config_size(image):
    """Read the linked model's configuration extent from its ELF64 section."""
    with Path(image).open('rb') as f:
        header = f.read(64)
        if header[:6] != b'\x7fELF\x02\x01' or struct.unpack_from('<H',header,18)[0] != 183:
            raise ValueError('expected an AArch64 ELF64 model')
        offset, = struct.unpack_from('<Q',header,40)
        stride,count,names = struct.unpack_from('<HHH',header,58)
        if stride != 64 or names >= count:
            raise ValueError('invalid section directory')
        f.seek(offset)
        sections = list(struct.iter_unpack('<IIQQQQIIQQ',f.read(stride*count)))
        f.seek(sections[names][4])
        table = f.read(sections[names][5])
        for name,_,_,_,start,length,*_ in sections:
            if table.startswith(b'.prism.config\0',name) and length == 8:
                f.seek(start)
                return struct.unpack('<Q', f.read(length))[0]
        raise ValueError('missing model configuration contract')


def run(image, ram, config, frames, *, model_data=b''):
    """Yield guest events for independent (tag, bytes) frames on one instance."""
    if config_size(image) != len(config):
        raise ValueError('model configuration length mismatch')
    env = os.environ.copy()
    with tempfile.TemporaryDirectory() as tmp:
        cmd, topology = machine(['qemu-system-aarch64'], env, tmp, ram)
        end = RAM + (ram << 20)
        kernel = Path(tmp)/'boot.elf'
        write_image(kernel, Path(image).read_bytes(), end, config, topology, model_data)
        cmd += ['-chardev','stdio,id=board,signal=off','-serial','chardev:board',
                '-kernel',str(kernel)]
        frames = iter(frames)
        with subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env) as proc:
            closing = False
            try:
                for raw in proc.stdout:
                    line = raw.decode().rstrip()
                    # The consumer or request iterator can pause indefinitely.
                    # Do not charge that idle interval to a polling guest UART.
                    if line == 'READY Ready':
                        proc.send_signal(signal.SIGSTOP)
                        try:
                            yield line
                            frame = next(frames, None)
                        finally:
                            proc.send_signal(signal.SIGCONT)
                    else:
                        yield line
                    if line.startswith(PROFILE['fault']+' '):
                        raise RuntimeError(line)
                    if line.startswith('DONE '):
                        if not closing:
                            raise RuntimeError('premature shutdown')
                        return
                    if line != 'READY Ready':
                        continue
                    closing = frame is None
                    tag, data = (0,b'') if closing else frame
                    if not closing and not tag and not data:
                        raise ValueError('reserved shutdown frame')
                    proc.stdin.write(struct.pack('<QQ',len(data),tag))
                    proc.stdin.write(data)
                    proc.stdin.flush()
                raise RuntimeError('board exited before unbind')
            finally:
                proc.terminate()


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('source', type=Path)
    p.add_argument('output', type=Path)
    p.add_argument('--observation',nargs=3,metavar=('PROVIDER','WORKLOAD','RESULT'))
    p.add_argument('--model',nargs=2,metavar=('EVIDENCE','MODEL_KAPPA'))
    args = p.parse_args()
    try:
        build(args.source, args.output, observation=args.observation, model=args.model)
    except subprocess.CalledProcessError as error:
        if error.stderr:
            raise SystemExit(error.stderr.decode(errors="replace")) from error
        raise

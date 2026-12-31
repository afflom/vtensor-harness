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


def build(output, *, observation=None, model=None, diagnostic=None):
    evidence, projection = admitted_provider()
    sysroot = ROOT.parent/'.local/sysroot'
    flags = ['--sysroot', str(sysroot)] if sysroot.exists() else []
    output = Path(output).absolute()
    if diagnostic is not None:
        if model is not None or observation is not None:
            raise ValueError('unauthorized frame substitution')
        body = diagnostic.read_bytes()
        if hashlib.sha256(body).hexdigest() != PROFILE['notificationTest']:
            raise ValueError('unbound diagnostic')
    elif model is None or observation is None:
        raise ValueError('workload admission and observation required')
    else:
        path, root = model
        if Path(path).resolve() == output.resolve():
            raise ValueError('model receipt cannot be an output')
    with tempfile.TemporaryDirectory(dir=output.parent) as folder:
        candidate = Path(folder)/"image.elf"
        main = Path(folder)/'entry.rs'
        harness = Path(os.environ.get('HARNESS', ROOT.parent.parent)).resolve()
        host = subprocess.check_output(['node', ROOT/'system/platform.mjs', harness], input=evidence)
        modules = json.loads(host)
        script = Path(folder)/'virt.ld'
        script.write_text(modules['script'])
        for name in ('platform', 'protocol'):
            (Path(folder)/(name+'.rs')).write_text(modules[name])
        if observation is not None:
            provider, workload, result = observation
            contract = dict(console=evidence.decode(), source=projection.decode(),
                            workload=dict(evidence=Path(path).read_text(), root=root))
            body = subprocess.check_output(
                ['node',ROOT/'system/link.mjs',harness,provider,workload,result],
                input=json.dumps(contract).encode(),stderr=subprocess.PIPE)
        unit=modules['unit']
        main.write_text(unit['source'])
        (Path(folder)/'lifecycle.rs').write_bytes(projection)
        frozen = Path(folder)/'frame.rs'
        frozen.write_bytes(body)
        inputs={'runtime':ROOT/'src/runtime.rs','observation':frozen}
        env=dict(os.environ)
        for key,name in unit['paths'].items():
            env[name]=str(inputs[key])
        # Rust selects the last matching prefix. Project the most specific
        # physical root last even when the output is under this checkout.
        roots={'runtime':ROOT,'generated':Path(folder)}
        mapped=[]
        for role,path in sorted(roots.items(),key=lambda pair:len(pair[1].parts)):
            mapped.extend(['--remap-path-prefix',str(path)+'='+unit['origins'][role]])
        subprocess.run(['rustc', '--edition='+unit['dialect'], *mapped, '--target='+unit['target'], *flags,
                        '-Cpanic=abort', '-Copt-level=3', '-Clink-arg=--undefined='+unit['symbol'], '-C', 'link-arg=-T'+str(script),
                        main, '-o', candidate], env=env, check=True)
        from board import placement
        from entry import verify
        binary = candidate.read_bytes()
        verify(binary,PROFILE,placement(binary))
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
    p.add_argument('output', type=Path)
    p.add_argument('--observation',nargs=3,required=True,metavar=('PROVIDER','WORKLOAD','RESULT'))
    p.add_argument('--model',nargs=2,required=True,metavar=('EVIDENCE','MODEL_KAPPA'))
    args = p.parse_args()
    try:
        build(args.output, observation=args.observation, model=args.model)
    except subprocess.CalledProcessError as error:
        if error.stderr:
            raise SystemExit(error.stderr.decode(errors="replace")) from error
        raise

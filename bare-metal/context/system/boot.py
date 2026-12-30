"""QEMU transport for a persistent AArch64 provider. No numerical work here."""
from pathlib import Path
import ast, sys, os, signal, struct, subprocess, tempfile, time
from media import BASE, Image
from volume import mount
from immutable import projections, directory, check

REBOOT = object()
from topology import machine, write_bank
from board import BANK, RAM, PROFILE

def serve(path,expected,ram,requests,firmware,prefix_state,trace,session=None,raw_mode=False):
    def log(*args):
        if trace:print(*args,file=sys.stderr,flush=True)
    if not path.is_file() or expected is None:
        raise ValueError('a pinned single disk is required')
    start=time.monotonic()
    with Image(path,expected) as image:
        if firmware is None:
            kernel=image.elf
            runs=directory(image.prefix)
        else:
            from media import replacement
            kernel=replacement(image,*firmware)
            runs=directory(firmware[0])
            log('firmware',firmware[1])
        with projections(image,runs) as (fd,size,key,pages):
            log('SEALED',key,'pages',pages,'bytes',size,'prepare_seconds',round(time.monotonic()-start,6))
            requests=iter(requests)
            while True:
                check(fd,size)
                log('ATTACH',key,'pages',pages)
                ok,reboot=_run(image,kernel,fd,ram,requests,prefix_state,trace,session,raw_mode,log)
                if not ok or not reboot:
                    return ok

def _run(image,code,fd,ram,requests,prefix_state,trace,session,raw_mode,log):
    env=os.environ.copy()
    prefix=BASE.parent/'.local/qemu/usr'
    exe='qemu-system-aarch64'
    cmd=[exe]
    if (prefix/'bin'/exe).is_file():
        cmd=[prefix/'bin'/exe,'-L',prefix/'share/qemu']
        env['LD_LIBRARY_PATH']=str(prefix/'lib/x86_64-linux-gnu')
    end=RAM+(ram<<20)
    if end<=BANK or (end+os.fstat(fd).st_size).bit_length()>struct.calcsize('Q')*8:
        raise ValueError('request bank outside virt RAM')
    start=time.monotonic()
    with tempfile.TemporaryDirectory() as tmp,mount(session) as context:
        kernel=Path(tmp)/'boot'
        kernel.write_bytes(code)
        bank=Path(tmp)/'board'
        mode=2 if raw_mode else int(session is not None)
        cmd,topology=machine(cmd,env,tmp,ram,projection=(fd,end))
        log('PHYSICAL ram_bytes',ram<<20,'rom_bytes',os.fstat(fd).st_size,'rom_base',end)
        config=struct.pack('<QQ',image.base,mode)+context.root
        write_bank(bank,BANK,end,config,topology,prefix_state)
        tape=str(context.path).replace(',',',,')
        drive=f'/proc/self/fd/{image.fd}'
        cmd+=['-chardev','stdio,id=board,signal=off','-serial','chardev:board',
              '-global','virtio-mmio.force-legacy=false',
              '-kernel',kernel,'-device',f'loader,file={bank},addr={BANK:#x},force-raw=on',
              '-drive',f'if=none,id=prism,file={drive},format=raw,readonly=on',
              '-device','virtio-blk-device,drive=prism',
              '-drive',f'if=none,id=history,file={tape},format=raw,werror=report,rerror=report',
              '-device','virtio-blk-device,drive=history']
        requests=iter(requests)
        log('boot',image.stamp,image.size)
        with subprocess.Popen(cmd,env=env,pass_fds=(image.fd,fd),stdin=subprocess.PIPE,stdout=subprocess.PIPE) as p:
            begun=previous=None
            closing=False
            reboot=False
            rejected=False
            try:
                for raw in p.stdout:
                    t=time.monotonic()
                    line=raw.decode('utf8').rstrip()
                    log(line)
                    if line.startswith('CHECKPOINT '):context.checkpoint(line)
                    if line.startswith('TEXT '):
                        sys.stdout.buffer.write(bytes(ast.literal_eval(line[5:])))
                        sys.stdout.buffer.flush()
                    if line.startswith('END '):
                        sys.stdout.buffer.write(b'\n')
                        sys.stdout.buffer.flush()
                    if line.startswith('REJECT ') and not trace:print(line,file=sys.stderr)
                    if line.startswith('PREFIX '):print('Prism board ready. '+line,file=sys.stderr,flush=True)
                    if line=='RESET':print('New conversation.',file=sys.stderr,flush=True)
                    if line.startswith(PROFILE['fault']+' '):raise RuntimeError(line)
                    if line.startswith('REJECT '):rejected=True
                    if line.startswith('prediction '):
                        log('first_seconds' if previous is None else 'next_seconds',
                              round(t-(begun if previous is None else previous),6))
                        previous=t
                    if line.startswith('DONE '):
                        if not closing:raise ValueError('premature shutdown')
                        break
                    if line!='READY Ready':continue
                    if begun is None:log('boot_seconds',round(t-start,6))
                    # Suspend only this VM between requests, without discarding RAM.
                    p.send_signal(signal.SIGSTOP)
                    try:pair=next(requests,None)
                    finally:p.send_signal(signal.SIGCONT)
                    reboot=pair is REBOOT
                    if pair is None or reboot:
                        closing=True
                        data,count=b'',0
                    else:
                        data,count=pair
                        if not data and not count:raise ValueError('reserved shutdown frame')
                    begun=time.monotonic()
                    previous=None
                    p.stdin.write(struct.pack('<QQ',len(data),count))
                    p.stdin.write(data)
                    p.stdin.flush()
                else:raise RuntimeError('guest did not settle')
            finally:
                p.terminate()

        if not rejected:context.publish()
        return not rejected,reboot

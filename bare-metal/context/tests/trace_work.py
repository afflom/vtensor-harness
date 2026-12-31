#!/usr/bin/env python3
"""Launch the standard machine with equally sized, observable volatile RAM."""
import os
import sys

cmd = [os.environ['PRISM_QEMU'], *sys.argv[1:]]
if '-kernel' in cmd:
    prefix = 'memory-backend-ram,id=work,size='
    index, = [i for i,s in enumerate(cmd) if s.startswith(prefix)]
    size = int(cmd[index][len(prefix):])
    fd = os.memfd_create('prism-work', flags=0)
    os.ftruncate(fd,size)
    ram = f'/proc/self/fd/{fd}'
    os.environ['PRISM_WORK'] = ram
    cmd[index] = f'memory-backend-file,id=work,size={size},mem-path={ram},share=on'
    cmd.extend(['-plugin',os.environ['PRISM_PROBE']])
os.execv(cmd[0],cmd)

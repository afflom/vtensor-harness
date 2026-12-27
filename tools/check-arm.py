"""Run after check-portable.mjs with Unicorn 2 and pyelftools installed."""
from pathlib import Path
from subprocess import check_call, check_output
from struct import unpack_from
from elftools.elf.elffile import ELFFile
from unicorn import Uc, UC_ARCH_ARM, UC_MODE_THUMB, UC_MODE_MCLASS
from unicorn.arm_const import (
    UC_CPU_ARM_CORTEX_M4, UC_ARM_REG_C1_C0_2, UC_ARM_REG_FPEXC,
    UC_ARM_REG_SP, UC_ARM_REG_LR, UC_ARM_REG_R0, UC_ARM_REG_R1, UC_ARM_REG_PC
)

out = Path('.local/products')
target = 'thumbv7em-none-eabihf'
native = out / 'check-operations'
firmware = out / 'check-operations.elf'
local = next(line.split(': ')[1] for line in check_output(['rustc', '-vV'], text=True).splitlines()
             if line.startswith('host: '))


def build(triple):
    return ['rustc', '--edition=2021', '-O', 'tools/check-operations.rs',
            '--extern', f'disclosed={out}/libdisclosed-{triple}.rlib',
            '--extern', f'check_admission={out}/libcheck_admission-{triple}.rlib',
            '--extern', f'prism_products={out}/libprism_products-{triple}.rlib']


check_call(build(local) + ['-o', native])
check_call(build(target) + [
                    '--target', target, '-Cpanic=abort', '-Clink-arg=--entry=evaluate_rows',
                    '-Clink-arg=-Ttext=0x10000', '-o', firmware])
reference = check_output([native])
ni, no = unpack_from('<II', reference)
data = reference[8:8 + ni * 4]
expected = reference[8 + ni * 4:]
assert len(expected) == 4 * no
cpu = Uc(UC_ARCH_ARM, UC_MODE_THUMB | UC_MODE_MCLASS)
cpu.ctl_set_cpu_model(UC_CPU_ARM_CORTEX_M4)
# Test-only memory map. Map each linked load segment at its own virtual address.
page = cpu.ctl_get_page_size()
pages = set()
with firmware.open('rb') as stream:
    elf = ELFFile(stream)
    entry = elf.header.e_entry
    for seg in elf.iter_segments():
        if seg.header.p_type != 'PT_LOAD':
            continue
        start = seg.header.p_vaddr
        for p in range(start - start % page, start + seg.header.p_memsz, page):
            if p not in pages:
                cpu.mem_map(p, page)
                pages.add(p)
        cpu.mem_write(start, seg.data())
ram, stack = 0x20000000, 0x20020000
cpu.mem_map(ram, stack - ram)
cpu.mem_write(ram, data)
stop = stack - page
cpu.reg_write(UC_ARM_REG_C1_C0_2, cpu.reg_read(UC_ARM_REG_C1_C0_2) | (0xf << 20))
cpu.reg_write(UC_ARM_REG_FPEXC, 1 << 30)
cpu.reg_write(UC_ARM_REG_SP, stop)
cpu.reg_write(UC_ARM_REG_LR, stop | 1)
cpu.reg_write(UC_ARM_REG_R0, ram)
cpu.reg_write(UC_ARM_REG_R1, ram + len(data))
cpu.emu_start(entry, stop, timeout=10_000_000)
assert cpu.reg_read(UC_ARM_REG_PC) == stop and cpu.reg_read(UC_ARM_REG_R0) == 1
assert cpu.mem_read(ram + len(data), len(expected)) == expected
print(f'Cortex-M4 emulation matched all {no} native words for RMS, gated HC, two delta steps, both IQ3 grids, Q8 and reordered grouped projections')

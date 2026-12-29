ENTRY(reset)
/* The virt FDT may live at 0x40000000. The input bank starts at 0x44000000. */
MEMORY { CODE (rwx) : ORIGIN = 0x40080000, LENGTH = 0x3f80000 }
SECTIONS {
  .text : { KEEP(*(.text.boot)) *(.text .text.*) } > CODE
  .rodata : { *(.rodata .rodata.*) } > CODE
  .data : { *(.data .data.*) *(.got .got.*) } > CODE
  .bss (NOLOAD) : { . = ALIGN(16); __bss_start = .; *(.bss .bss.* COMMON) . = ALIGN(16); __bss_end = .; } > CODE
  __stack_top = ORIGIN(CODE) + LENGTH(CODE);
  /DISCARD/ : { *(.eh_frame*) }
}

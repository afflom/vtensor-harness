/**
 * Deterministic 4 KiB page / tile workload generators mirroring afflom/vRAM's
 * benchmark classes (S, F, M, U, R, D, W) for testing KV-cache spill,
 * SavedState write-back, and Verdant-style representation efficiency.
 */
export const VRAM_WORKLOAD_CLASSES = Object.freeze({
  S: 'rank-two-selector',
  F: 'tiled-dyadic-factors',
  M: 'mixed',
  U: 'pseudorandom-literal',
  R: 'repeated-literals',
  D: 'dense-with-sparse-edits',
  W: 'recurring-dense-bases',
});

function xorshift32(seed) {
  let x = (seed || 1) >>> 0;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x >>> 0;
  };
}

export function generateVramPage(kind, index, { pageBytes = 4096, seed = 1337 } = {}) {
  const buf = new Uint8Array(pageBytes);
  const next = xorshift32(seed + index * 2654435761);

  switch (kind) {
    case 'S': {
      // Rank-two / 64-row binary column selector pattern
      const a = next() & 0xff;
      const b = next() & 0xff;
      for (let row = 0; row < pageBytes / 64; row += 1) {
        const mask = next();
        for (let col = 0; col < 64; col += 1) {
          buf[row * 64 + col] = ((mask >>> (col & 31)) & 1) ? a : b;
        }
      }
      break;
    }
    case 'F': {
      // Dyadic 16x16 tiled blocks across a 64x64 matrix
      for (let r = 0; r < 64; r += 1) {
        for (let c = 0; c < 64; c += 1) {
          const tileId = ((r >> 4) << 2) | (c >> 4);
          buf[r * 64 + c] = (tileId * 17 + (index & 0x0f)) & 0xff;
        }
      }
      break;
    }
    case 'R': {
      // Repeated literal base (reuses 4 base patterns)
      const base = xorshift32(seed + (index % 4) * 97);
      for (let i = 0; i < pageBytes; i += 1) buf[i] = base() & 0xff;
      break;
    }
    case 'D': {
      // Dense immutable base + 16 sparse byte edits
      const base = xorshift32(seed + 7);
      for (let i = 0; i < pageBytes; i += 1) buf[i] = base() & 0xff;
      for (let e = 0; e < 16; e += 1) {
        buf[next() % pageBytes] ^= (next() & 0xff) || 1;
      }
      break;
    }
    case 'W': {
      // Recurring dense bases across a 64-base working set
      const base = xorshift32(seed + (index % 64) * 7919);
      for (let i = 0; i < pageBytes; i += 1) buf[i] = base() & 0xff;
      break;
    }
    case 'M': {
      const sub = ['S', 'F', 'R', 'D', 'U'][index % 5];
      return generateVramPage(sub, index, { pageBytes, seed });
    }
    case 'U':
    default: {
      for (let i = 0; i < pageBytes; i += 1) buf[i] = next() & 0xff;
      break;
    }
  }
  return buf;
}

import { readFileSync, readdirSync } from 'node:fs';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import { address } from '../src/prism/admission.mjs';
import { join } from 'node:path';

// Keep the native and browser adaptations in the admission graph. Adding,
// removing, renaming or editing a patch requires a new emission.
export function patchSet() {
  const entries = {};
  for (const dir of ['native','pages','prism']) {
    for (const file of readdirSync(dir).filter(f => f.endsWith('.patch')).sort()) {
      const path = join(dir,file);
      entries[path] = kappa(readFileSync(path));
    }
  }
  return address(entries);
}

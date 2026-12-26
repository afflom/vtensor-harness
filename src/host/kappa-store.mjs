import { equalKappa } from '../prism/simd.mjs';
import { payloadKappa as kappa } from '../prism/payload.mjs';
import { address } from '../prism/admission.mjs';

// Like holowhat's OPFS KappaStore, keep placements, never a second weight
// pack. Each immutable backing Blob is an extent of the existing GGUF cache.
// Coordinates find an address. Only that address may claim a resident slot.
export class KappaStore {
  #placements = new Map();
  #views = new Map();
  #uniqueBytes = 0;
  #sourceBytes = 0;
  #reuses = 0;

  async #read(blob, start, length) {
    const bytes = new Uint8Array(await blob.slice(start, start + length).arrayBuffer());
    if (bytes.length !== length) throw new Error('Incomplete weight tile');
    this.#sourceBytes += bytes.length;
    return bytes;
  }

  async identify(blob, start, length) {
    let views = this.#views.get(blob);
    if (!views) this.#views.set(blob, views = new Map());
    const coordinate = start + "/" + length;
    const known = views.get(coordinate);
    if (known) {
      if (known.length !== length) throw new Error('Inconsistent weight view');
      return { key: known.key };
    }
    const bytes = await this.#read(blob, start, length);
    const key = kappa(bytes);
    views.set(coordinate, { key, length });
    if (!this.#placements.has(key)) {
      this.#placements.set(key, { blob, start, length });
      this.#uniqueBytes += length;
    } else {
      this.#reuses++;
    }
    return { key, bytes };
  }

  async resolve(key) {
    const location = this.#placements.get(key);
    if (!location) throw new Error('Unknown weight address');
    const bytes = await this.#read(location.blob, location.start, location.length);
    if (!equalKappa(kappa(bytes), key)) throw new Error('Weight backing changed');
    return bytes;
  }

  // Captures exactly the observed views. This is not a digest of unread bytes.
  root() {
    return address(Array.from(this.#views.values(), views =>
      [...views.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)));
  }

  stats() {
    return { uniqueBytes: this.#uniqueBytes, sourceBytes: this.#sourceBytes,
      uniqueTiles: this.#placements.size, duplicateTiles: this.#reuses };
  }
}

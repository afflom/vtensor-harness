import { equalKappa } from '../prism/simd.mjs';
import { payloadKappa as kappa } from '../prism/payload.mjs';

// Like holowhat's OPFS KappaStore, keep placements, never a second weight
// pack. Each immutable backing Blob is an extent of the existing GGUF cache.
// Coordinates find an address. Only that address may claim a resident slot.
export class KappaStore {
  #placements = new Map();
  #views = new Map();
  #uniqueBytes = 0;
  #sourceBytes = 0;
  #sourceRuns = 0;
  #reuses = 0;

  async #read(blob, start, length) {
    const bytes = blob instanceof Blob
      ? new Uint8Array(await Blob.prototype.arrayBuffer.call(Blob.prototype.slice.call(blob,start,start+length)))
      : new Uint8Array(await blob.slice(start,start+length).arrayBuffer());
    if (bytes.length !== length) throw new Error('Incomplete weight tile');
    this.#sourceBytes += bytes.length;
    this.#sourceRuns++;
    return bytes;
  }

  lookup(blob, start, length) {
    return this.#views.get(blob)?.get(start + '/' + length)?.key;
  }

  // Physical coalescing must never change logical payload identities.
  async identifyRun(blob, run) {
    const { start, length, parts } = run;
    if (parts.length === 1) return [await this.identify(blob, start, length)];
    const bytes = await this.#read(blob, start, length);
    return parts.map(part => {
      const off = part.start - start;
      return this.#bind(blob, part.start, part.length, bytes.subarray(off, off + part.length));
    });
  }

  async identify(blob, start, length) {
    const key = this.lookup(blob, start, length);
    if (key) return { key, known: true };
    return this.#bind(blob, start, length, await this.#read(blob, start, length));
  }

  #bind(blob, start, length, bytes) {
    let views = this.#views.get(blob);
    if (!views) this.#views.set(blob, views = new Map());
    const coordinate = start + "/" + length;
    const known = views.get(coordinate);
    if (bytes.length !== length) throw Error('Invalid weight extent');
    // An exact native Blob generation owns immutable bytes. External
    // readers can change their backing and always require a new proof.
    if (known && blob instanceof Blob) return {key:known.key,bytes,known:true};
    const key = kappa(bytes);
    if (known) {
      if (!equalKappa(known.key, key)) throw Error('Weight backing changed');
      return { key, bytes, known:true };
    }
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
    if (!(location.blob instanceof Blob) && !equalKappa(kappa(bytes), key)) throw new Error('Weight backing changed');
    return bytes;
  }

  stats() {
    return { uniqueBytes: this.#uniqueBytes, sourceBytes: this.#sourceBytes, sourceRuns: this.#sourceRuns,
      uniqueTiles: this.#placements.size, duplicateTiles: this.#reuses };
  }
}

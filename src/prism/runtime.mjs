/**
 * Direct bindings to prism-code@0.11.19 so the harness never hand-rolls
 * BLAKE3 / kappa digests, RFC 8785 JCS canonicalization, or .holo archive verification.
 */
export {
  blake3,
  blake3Hex,
  kappa,
  canonicalJson,
  canonicalize,
  load,
  loadArchive,
  encodeArchive,
  inspect,
  compileGuest,
  createPrism,
  memoryCapabilityStore,
} from '../../node_modules/prism-code/src/index.mjs';

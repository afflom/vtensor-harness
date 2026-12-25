# UOR Tensor Streaming Harness (`uor.tensor-streaming.v1`)

End-to-end browser + WASM32 + CLI streaming harness built directly on **`prism-code@0.11.19`**, **`afflom/vRAM`**, and **`afflom/vTensor`**.

## Architecture & Modules

- **`src/lib.rs` & `Cargo.toml`** — Portable `wasm32-unknown-unknown` + optional `native-host` Rust bridge binding:
  - `vtensor_buffer_region::run` & `vtensor_matrix_q8` from `vendor/vtensor`
  - `vram_read_window::run`, `vram_mixed_read::run`, `vram_word::run`, and `vram_empty_group::run` from `vendor/vram`
  - `uor.wasm-host.abi.v3` slot-addressed ring imports (`kappa_probe`, `ring_prefetch`, `ring_wait`, `ring_release`) and `vtensor_project_slot` export
- **`src/packer/gguf-uorc-packer.mjs` & `tools/pack-gguf.mjs`** — GGUF v2/v3 parser and UORC v6 (`MAGIC_V6`, BLAKE3-sealed) packer built on `prism-code/src/uorc.mjs` (`writeObjects` / `readObjects`), `canonicalJson`, and `blake3Hex`, outputting GGML super-block-aligned `codec=0` tiles plus `uor.tensor-catalog.v1` and `uor.tensor-shard.v1` manifests.
- **`src/provider/`** — `UorBrowserProvider` (`uor-browser-provider.mjs`), Dedicated Worker OPFS `FileSystemSyncAccessHandle` slab store + IndexedDB `κ` index (`opfs-worker.mjs`), and `vRAM`-style extent-bounded coalesced read planner (`coalesced-slab-reader.mjs`).
- **`src/host/`** — Fixed 256 MiB `RingArena` (`ring-arena.mjs`) and pluggable `VTensorAdapter` (`vtensor-adapter.mjs`).
- **`src/harness/runner.mjs` & `automation/operate.mjs`** — Coalesced Credit-AIMD prefetch runner with bidirectional KV-cache / `SavedState` spill & restore, plus automated regime and `vRAM` (`S`/`F`/`M`/`U`/`R`/`D`/`W`) workload sweeps producing BLAKE3-sealed `uor.harness-sweep.v1` receipts.
- **`web/index.html` & `server.mjs`** — `COOP`/`COEP` + HTTP `Range` browser benchmark UI supporting synthetic 30B-A3B MoE runs, local `.gguf` UORC v6 packing, and drop-in compiled `vTensor.wasm`.

## Commands

```bash
npm test                 # 7 integration & unit tests
npm run pack:synthetic   # Pack a synthetic MoE Q8_0 GGUF v3 into UORC v6 + catalog/shard JSON
npm run sweep            # Run ingest_only vs every_load + S/F/M/U/R/D/W sweep -> dist/sweep-receipt.json
npm run serve            # Start COOP/COEP + Range dev server on http://localhost:8787
npm run build:wasm       # Build wasm32-unknown-unknown guest (requires cargo/rustc)
```

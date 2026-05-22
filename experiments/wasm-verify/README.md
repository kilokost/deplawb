# experiment · wasm-verify

Proof-of-concept: compile the verification path to WebAssembly so install
clients without a Node runtime (e.g. browser extensions, embedded build
agents) can validate ref-update certificates and CID matches against the
same protocol primitives.

Status: spike. Not part of the published package. Lives on this branch only.

## Approach

1. AssemblyScript wrapper around `@noble/curves`/`@noble/hashes` exposing:
   - `verify_ed25519(sig: Uint8Array, msg: Uint8Array, pk: Uint8Array): bool`
   - `sha256(msg: Uint8Array): Uint8Array`
2. Re-implement `canonicalize` in AssemblyScript (smallest surface area).
3. Single `verify_ref_update(blob: Uint8Array): u8` entry point that consumes
   a length-prefixed payload and returns 0 (refused) or 1 (verified).

## Open questions

- Bundle size budget: target <40 KB gzipped for the wasm module.
- Cold-start latency: cost of decoding base58btc + base64 in wasm vs JS.
- Streaming CID computation for large tarballs without buffering everything.

## Why this might not ship

The current Node 20 + browser-fetch path already runs the verification on
modest hardware in <1 ms per ref-update. A wasm module is only worth its
deployment cost in environments where Node is unavailable; in those
environments, a static bundle of the TS sources transpiled to ES2022 is
already small enough. The experiment exists to measure that, not to
preempt the decision.

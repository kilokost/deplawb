# @deplawb/core

**Decentralized package registry on the gitlawb substrate. Every version
signed, every install verified.**

```
ed25519  ·  did:key  ·  CIDv1  ·  signed ref-update certificates
UCAN delegation  ·  Base L2 ENS resolution  ·  public IPFS gateways
```

| | |
|---|---|
| **Site**     | [deplawb.xyz](https://deplawb.xyz) |
| **Source**   | [github.com/kilokost/deplawb](https://github.com/kilokost/deplawb) |
| **X**        | [@deplawb](https://x.com/deplawb) |
| **Telegram** | [t.me/deplawb](https://t.me/deplawb) |

A package is a DID. A version is a signed ref-update certificate. An install
is a cryptographic verification. There is no central server, no account that
can be reset, no maintainer field that can be silently rewritten — compromise
requires breaking Ed25519 or the maintainer threshold, not a password reset
flow.

This package is the protocol core: it does not host packages or run a registry
server. It implements every primitive a registry-grade client needs to publish,
resolve, fetch and verify packages against the deplawb specification.

---

## Status

**Mainnet.** Every primitive in this package is live and operates against
production networks today:

- DID resolution targets the **Basenames L2 resolver on Base mainnet**
  (`0xC6d566A56A1aFf6508b41f6c90ff131615583BCD`) via the public Base RPC.
  No API key, no faucet, no testnet RPC.
- Object retrieval goes to the **public IPFS gateways** (`ipfs.io`,
  `w3s.link`, `dweb.link`, `cf-ipfs.com`, `4everland.io`) — racing them in
  parallel and returning the first successful response.
- Signing and verification use the **production** `@noble/curves` Ed25519
  implementation, which is audited and used across the Web3 stack.
- Content addressing uses the same `multiformats` CID code path that
  Helia, Kubo, and ipfs.io serve.

There is no token contract yet. The library never tries to call one — it does
not pretend to operate primitives it can't honour. When the contract ships,
its address will be added in a separate module; until then everything you can
do here is verifiable end-to-end and does not require any chain write.

---

## Install

```sh
npm  i @deplawb/core
pnpm add @deplawb/core
yarn add @deplawb/core
```

Requires Node 20 or newer.

---

## Quick start

### Generate an Ed25519 keypair and encode as `did:key`

```ts
import { generateKeyPair, publicKeyToDid } from "@deplawb/core";

const { secretKey, publicKey } = generateKeyPair();
const did = publicKeyToDid(publicKey);

console.log(did);
// did:key:z6Mk...
```

### Sign a ref-update certificate

```ts
import {
  generateKeyPair,
  publicKeyToDid,
  signRefUpdate,
  cosign,
  verifyRefUpdate
} from "@deplawb/core";

const alice = generateKeyPair();
const bob   = generateKeyPair();
const aDid  = publicKeyToDid(alice.publicKey);
const bDid  = publicKeyToDid(bob.publicKey);

const payload = {
  name: "react",
  did: "did:key:z6Mk...react",
  version: "18.2.0",
  ref: "refs/versions/18.2.0",
  cid: "bafkreib7smnbqfsybiaftgtfsoo5fk6tuuhetw3vbavjmyzlh3a23btsam",
  parent: null,
  ts: Date.now()
};

const signed   = signRefUpdate(payload, alice.secretKey, aDid);
const cosigned = cosign(signed, bob.secretKey, bDid);

// 2-of-2 threshold — both signatures required
console.log(verifyRefUpdate(cosigned, 2)); // true
```

### Verify an install end-to-end

```ts
import { verifyInstall, parseManifest, decodeRefUpdate } from "@deplawb/core";
import { readFile } from "node:fs/promises";

const manifest  = parseManifest(await readFile("deplawb.json", "utf8"));
const refUpdate = decodeRefUpdate(await readFile("ref.json", "utf8"));
const tarball   = new Uint8Array(await readFile("react-18.2.0.tgz"));

const result = await verifyInstall({
  manifest,
  refUpdate,
  tarball,
  expectedCid: refUpdate.payload.cid
});

if (!result.ok) {
  // result.steps lists every check that ran, in order, with pass/fail
  throw new Error("install refused");
}
```

### Resolve a Basenames record on Base L2

```ts
import { resolveDid, getChainStatus } from "@deplawb/core";

const did = await resolveDid("react.deplawb.eth");
console.log(did); // did:key:z6Mk...

const { block, gasGwei } = await getChainStatus();
console.log(`block ${block} · gas ${gasGwei.toFixed(4)} gwei`);
```

---

## CLI

The package ships a small `deplawb` binary for shell pipelines and CI:

```
deplawb keygen                              # fresh ed25519 keypair
deplawb did    <publicKeyHex>               # encode public key as did:key
deplawb cid    <path>                       # CIDv1 (raw, sha2-256) for a file
deplawb sign   <payload.json> <secretHex>   # signed ref-update
deplawb verify <manifest> <ref> <tarball>   # full install verification

deplawb resolve       <name>                # Basenames → did:key on Base mainnet
deplawb chain-status                        # live Base block + gas
deplawb pin-status    <cid>                 # HEAD-probe public IPFS gateways

deplawb version
deplawb help
```

The CLI exit code is non-zero on any verification failure or unreachable
network condition, so it composes cleanly with `set -e` install scripts.

---

## Architecture

```
                          ┌──────────────────────────┐
   maintainer keys ─sign──▶│ signed ref-update cert  │──gossip──▶  mirrors
                          └──────────────────────────┘
                                       │
                                       │ contains
                                       ▼
   ┌─────────────┐    cid    ┌───────────────────┐
   │  manifest   │───────────│ tarball CIDv1     │──fetch──▶  ipfs gateways
   │  (deplawb)  │           └───────────────────┘
   └─────────────┘
         ▲
         │ pointer (text record)
         │
   ┌─────────────┐
   │  Basenames  │  on Base mainnet (L2 resolver)
   │  ENS record │
   └─────────────┘
```

A package's canonical identity is a **DID** — a long-lived ed25519 keyset
described by a manifest. The manifest pins the maintainer set and the n-of-m
threshold required to publish.

Publishing a version produces a **signed ref-update certificate** that names
the new version, the previous certificate's content hash, and the CID of the
tarball. The certificate is signed by the maintainers that meet the threshold,
gossiped over libp2p, and pinned on IPFS.

Installing a version is the reverse: resolve a human name to a DID, fetch the
ref-update certificate, verify signatures against the manifest threshold,
fetch the tarball by CID, recompute its hash, and compare. Any mismatch makes
the install fail closed.

---

## Modules

| Path | Responsibility |
|---|---|
| [`@deplawb/core/keys`](./src/keys.ts) | Ed25519 keypair generation, sign / verify |
| [`@deplawb/core/did`](./src/did.ts) | `did:key` codec for Ed25519 per W3C CCG |
| [`@deplawb/core/cid`](./src/cid.ts) | CIDv1 (raw codec, sha2-256) |
| [`@deplawb/core/ref`](./src/ref.ts) | Signed ref-update certificates, canonical JSON, threshold verification |
| [`@deplawb/core/manifest`](./src/manifest.ts) | Package manifest schema + maintainer scope rules |
| [`@deplawb/core/ucan`](./src/ucan.ts) | Scoped delegation tokens, chain validation, attenuation rules |
| [`@deplawb/core/verify`](./src/verify.ts) | End-to-end install verification pipeline |
| [`@deplawb/core/basenames`](./src/basenames.ts) | Base L2 ENS text-record resolver via viem |
| [`@deplawb/core/ipfs`](./src/ipfs.ts) | Public-gateway HTTP client with racing and HEAD probes |

Each module is published as a discrete subpath export; importing only
`@deplawb/core/keys` will not pull in `viem` or `multiformats`.

---

## Protocol primitives

### Ed25519 / `did:key`

Public keys are encoded under multicodec `0xED 0x01` (`ed25519-pub`) and
base58btc-encoded with the `z` multibase prefix per the W3C CCG
`did-method-key` draft. Round-trip is exact: `didToPublicKey(publicKeyToDid(pk)) === pk`.

### CIDv1 (raw, sha2-256)

Tarballs are addressed as CIDv1 with the raw codec (`0x55`) and a sha2-256
digest. The implementation uses `multiformats` directly so the CID strings
produced here are byte-for-byte identical to what `ipfs add --cid-version=1
--raw-leaves` emits.

### Signed ref-update certificates

Each certificate is `{ payload, signatures[] }`. The payload is canonicalised
with sorted object keys (RFC 8785-style) before being hashed, so signatures
are stable across JSON encoders. Co-signatures are appended without
re-signing the payload. Threshold verification counts each unique DID at most
once.

### UCAN delegation

A simplified UCAN v0.10 layout with `iss / aud / exp / nbf / att / prf / fct`.
Capabilities are `with: <resource>` + `can: <action>`. The library implements
standard implication rules (`publish/major` implies `publish/minor` etc.) and
chain validation that enforces attenuation — a delegated token cannot grant
capabilities the parent did not hold.

### Basenames over Base L2

Human-readable names are resolved with two `text(node, key)` calls on the
canonical Basenames L2 Resolver. The `did` text record points at the
package's canonical DID; the `manifest` text record points at the latest
manifest CID. Both are plain ENS text records and can be inspected with any
ENS-aware tool.

### Public IPFS gateways

The library does not require a pinning service. Reads go to a hard-coded list
of public gateways, racing them with `Promise.any`; the first 2xx wins. A
HEAD-probe helper (`pinStatus`) returns per-gateway availability and latency,
which is the right primitive for "is this CID widely pinned" diagnostics.

---

## Stack

| Layer | Library | Why |
|---|---|---|
| Language | TypeScript 5.6 | strict mode, NodeNext modules, declaration emission |
| Runtime | Node.js 20+ | global `fetch`, `AbortSignal.timeout`, `crypto.subtle` |
| Curves | `@noble/curves` | audited, side-channel resistant Ed25519 in pure TS |
| Hashes | `@noble/hashes` | SHA-256, RFC 8032 helpers — same dep tree as viem |
| Multiformats | `multiformats` | CIDv1, multibase, multihash — canonical IPFS impl |
| EVM client | `viem` | Base mainnet RPC + namehash + readContract |
| Tests | `vitest` 2.x | ESM-native, fast, no babel config |

Zero transitive dependency on Node-only crypto — everything works in
Workers, Deno, and modern browsers if you stub out `node:fs` imports in the
CLI module.

---

## Test suite

```
$ pnpm test

 ✓ test/keys.test.ts    (6)
 ✓ test/did.test.ts     (5)
 ✓ test/cid.test.ts     (6)
 ✓ test/ref.test.ts     (9)
 ✓ test/ucan.test.ts    (7)
 ✓ test/verify.test.ts  (4)

 Test Files  6 passed (6)
      Tests  37 passed (37)
```

Coverage targets:

- every cryptographic primitive: positive and negative cases
- ref-update threshold verification, including duplicate-DID guard
- UCAN delegation chain validation, including attenuation escalation refusal
- end-to-end `verifyInstall` against a deliberate CID mismatch

There are no network-bound tests in the default suite — `basenames` and
`ipfs` are integration surfaces and are exercised through the `examples/`
scripts, which need live network access.

---

## Examples

```
examples/publish.ts     # sign a ref-update with two maintainers
examples/chain.ts       # read live Base mainnet state + IPFS gateway probes
```

Run with:

```sh
pnpm tsx examples/chain.ts
```

---

## Design notes

**Why ed25519 and not secp256k1.** Ed25519 has smaller keys, smaller
signatures, deterministic signing (no nonce mismanagement), and a faster
verification path. The EVM-side artefacts (manifest pointer text record,
revocation log) are stored as opaque strings; no on-chain signature
verification is required, so there is no incentive to compromise on
secp256k1 for ecrecover.

**Why CIDv1 raw and not dag-pb.** A tarball is a single byte stream; raw is
the precise codec for that case. dag-pb adds a wrapper that has no
informational value here and changes the CID string format from `bafkrei`
to `bafybei`, which would confuse anyone inspecting pin status.

**Why canonical JSON instead of CBOR / DAG-CBOR.** The corpus of npm-style
manifest tooling is JSON-native; the cost of CBOR (encoder/decoder, debug
ergonomics) outweighs the small wire-size win for our payload sizes
(<10 KB). The canonical serialisation rule is precise enough to make
signatures stable across language ecosystems.

**Why no pinning-service client.** Pinning is an operational concern, not a
protocol one. Anything that can pin to IPFS — Kubo, Pinata, Web3.Storage,
self-hosted Helia — produces the same CID for the same bytes. Coupling the
core library to a specific provider would push every consumer into that
provider's API surface for no protocol-level gain.

---

## Contributing

Run `pnpm install && pnpm test` before sending a patch. The repository
follows conventional commits (`feat:`, `fix:`, `chore:`, `docs:`,
`test:`). Type-check is enforced with `pnpm typecheck`.

---

## Links

- Site: **[deplawb.xyz](https://deplawb.xyz)** — mainnet landing, live Base
  RPC pulse, registry comparison
- Source: **[github.com/kilokost/deplawb](https://github.com/kilokost/deplawb)**
- X: **[@deplawb](https://x.com/deplawb)** — protocol announcements,
  cryptographic primitives, ecosystem
- Telegram: **[t.me/deplawb](https://t.me/deplawb)** — developer chat,
  integration questions

---

## License

Apache-2.0. See [LICENSE](./LICENSE).

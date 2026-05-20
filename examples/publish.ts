/**
 * Example: produce a signed ref-update for a package version.
 *
 * Run with:
 *   pnpm tsx examples/publish.ts
 */
import { readFile } from "node:fs/promises";
import {
  generateKeyPair,
  publicKeyToDid,
  bytesToCidString,
  signRefUpdate,
  cosign,
  encodeRefUpdate,
  type RefUpdatePayload
} from "../src/index.js";

async function main() {
  // Two maintainers — threshold 2-of-2 for this example.
  const a = generateKeyPair();
  const b = generateKeyPair();
  const didA = publicKeyToDid(a.publicKey);
  const didB = publicKeyToDid(b.publicKey);
  const pkgDid = publicKeyToDid(generateKeyPair().publicKey);

  // Tarball bytes — use a real file in production.
  const tarball = await readFile(process.argv[2] ?? "package.json");
  const cid = await bytesToCidString(new Uint8Array(tarball));

  const payload: RefUpdatePayload = {
    name: "example",
    did: pkgDid,
    version: "1.0.0",
    ref: "refs/versions/1.0.0",
    cid,
    parent: null,
    ts: Date.now()
  };

  // Sign + cosign.
  let ref = signRefUpdate(payload, a.secretKey, didA);
  ref = cosign(ref, b.secretKey, didB);

  console.log(encodeRefUpdate(ref));
  console.error(`signed by ${didA}`);
  console.error(`cosigned by ${didB}`);
  console.error(`tarball cid ${cid}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

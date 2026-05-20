import { describe, expect, it } from "vitest";
import { generateKeyPair } from "../src/keys.js";
import { publicKeyToDid } from "../src/did.js";
import { bytesToCidString } from "../src/cid.js";
import { signRefUpdate, cosign, type RefUpdatePayload } from "../src/ref.js";
import type { Manifest } from "../src/manifest.js";
import { verifyInstall } from "../src/verify.js";

describe("verifyInstall — end-to-end", () => {
  it("passes for a valid 2-of-3 publish", async () => {
    const a = generateKeyPair();
    const b = generateKeyPair();
    const c = generateKeyPair();
    const dA = publicKeyToDid(a.publicKey);
    const dB = publicKeyToDid(b.publicKey);
    const dC = publicKeyToDid(c.publicKey);

    const pkgDid = publicKeyToDid(generateKeyPair().publicKey);

    const manifest: Manifest = {
      name: "react",
      did: pkgDid,
      threshold: 2,
      maintainers: [
        { did: dA, scopes: ["publish.major"] },
        { did: dB, scopes: ["publish.minor"] },
        { did: dC, scopes: ["publish.patch"] }
      ]
    };

    const tarball = new TextEncoder().encode("fake-tarball-bytes");
    const cid = await bytesToCidString(tarball);

    const payload: RefUpdatePayload = {
      name: "react",
      did: pkgDid,
      version: "18.2.0",
      ref: "refs/versions/18.2.0",
      cid,
      parent: null,
      ts: 1714914000000
    };

    const signed = signRefUpdate(payload, a.secretKey, dA);
    const cosigned = cosign(signed, b.secretKey, dB);

    const result = await verifyInstall({
      manifest,
      refUpdate: cosigned,
      tarball,
      expectedCid: cid
    });

    expect(result.ok).toBe(true);
    const names = result.steps.map((s) => s.name);
    expect(names).toContain("signature-threshold");
    expect(names).toContain("tarball-cid");
    expect(names).toContain("expected-cid");
  });

  it("refuses when threshold is not met", async () => {
    const a = generateKeyPair();
    const dA = publicKeyToDid(a.publicKey);
    const pkgDid = publicKeyToDid(generateKeyPair().publicKey);

    const manifest: Manifest = {
      name: "react",
      did: pkgDid,
      threshold: 2,
      maintainers: [
        { did: dA, scopes: ["publish.major"] },
        { did: publicKeyToDid(generateKeyPair().publicKey), scopes: ["publish.minor"] }
      ]
    };

    const tarball = new Uint8Array([1, 2, 3]);
    const cid = await bytesToCidString(tarball);

    const payload: RefUpdatePayload = {
      name: "react", did: pkgDid, version: "1.0.0", ref: "refs/versions/1.0.0",
      cid, parent: null, ts: 0
    };
    const signed = signRefUpdate(payload, a.secretKey, dA);

    const result = await verifyInstall({
      manifest, refUpdate: signed, tarball, expectedCid: cid
    });
    expect(result.ok).toBe(false);
  });

  it("refuses when tarball CID does not match payload.cid", async () => {
    const a = generateKeyPair();
    const dA = publicKeyToDid(a.publicKey);
    const pkgDid = publicKeyToDid(generateKeyPair().publicKey);

    const manifest: Manifest = {
      name: "react", did: pkgDid, threshold: 1,
      maintainers: [{ did: dA, scopes: ["publish.major"] }]
    };

    const realTarball = new Uint8Array([1, 2, 3]);
    const fakeTarball = new Uint8Array([9, 9, 9]);
    const cid = await bytesToCidString(realTarball);

    const payload: RefUpdatePayload = {
      name: "react", did: pkgDid, version: "1.0.0", ref: "refs/versions/1.0.0",
      cid, parent: null, ts: 0
    };
    const signed = signRefUpdate(payload, a.secretKey, dA);

    const result = await verifyInstall({
      manifest, refUpdate: signed, tarball: fakeTarball, expectedCid: cid
    });
    expect(result.ok).toBe(false);
    expect(result.steps.find((s) => s.name === "tarball-cid")?.ok).toBe(false);
  });

  it("refuses if a signer is not in the maintainer set", async () => {
    const stranger = generateKeyPair();
    const dStranger = publicKeyToDid(stranger.publicKey);
    const pkgDid = publicKeyToDid(generateKeyPair().publicKey);

    const manifest: Manifest = {
      name: "react", did: pkgDid, threshold: 1,
      maintainers: [
        { did: publicKeyToDid(generateKeyPair().publicKey), scopes: ["publish.major"] }
      ]
    };

    const tarball = new Uint8Array([1]);
    const cid = await bytesToCidString(tarball);
    const payload: RefUpdatePayload = {
      name: "react", did: pkgDid, version: "1.0.0", ref: "refs/versions/1.0.0",
      cid, parent: null, ts: 0
    };
    const signed = signRefUpdate(payload, stranger.secretKey, dStranger);

    const result = await verifyInstall({
      manifest, refUpdate: signed, tarball, expectedCid: cid
    });
    expect(result.ok).toBe(false);
    expect(result.steps.find((s) => s.name === "signers-known")?.ok).toBe(false);
  });
});

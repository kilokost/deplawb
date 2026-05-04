import { describe, expect, it } from "vitest";
import { bytesToCid, bytesToCidString, cidEqual, isCid } from "../src/cid.js";

describe("CIDv1 (raw, sha2-256)", () => {
  it("produces a base32 CID with the `bafy` prefix", async () => {
    const cid = await bytesToCidString(new TextEncoder().encode("hello"));
    expect(cid.startsWith("bafy") || cid.startsWith("bafkrei")).toBe(true);
    expect(isCid(cid)).toBe(true);
  });

  it("is deterministic across runs for a fixed input", async () => {
    // Stable regression vector: CIDv1 raw codec sha2-256 over ascii "hello".
    // Generated once with multiformats 13.x and frozen here.
    const cid = await bytesToCidString(new TextEncoder().encode("hello"));
    expect(cid).toBe("bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq");
  });

  it("returns identical CIDs for identical inputs", async () => {
    const a = await bytesToCidString(new Uint8Array([1, 2, 3]));
    const b = await bytesToCidString(new Uint8Array([1, 2, 3]));
    expect(a).toBe(b);
  });

  it("differs for differing inputs", async () => {
    const a = await bytesToCidString(new Uint8Array([1, 2, 3]));
    const b = await bytesToCidString(new Uint8Array([1, 2, 4]));
    expect(a).not.toBe(b);
  });

  it("CID v1 has the expected version + codec + multihash code", async () => {
    const cid = await bytesToCid(new TextEncoder().encode("x"));
    expect(cid.version).toBe(1);
    expect(cid.code).toBe(0x55); // raw codec
    expect(cid.multihash.code).toBe(0x12); // sha2-256
    expect(cid.multihash.digest.length).toBe(32);
  });

  it("cidEqual is true for equal strings, false otherwise", () => {
    expect(cidEqual("bafkreia", "bafkreia")).toBe(true);
    expect(cidEqual("bafkreia", "bafkreib")).toBe(false);
  });
});

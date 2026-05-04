/**
 * Package manifest (`deplawb.json`).
 *
 * The manifest pins, per package:
 *   • the canonical DID
 *   • the set of maintainer DIDs and their delegated scopes
 *   • the n-of-m signature threshold for publish
 *
 * Manifests themselves are content-addressed: changes to maintainers or
 * threshold produce a new manifest CID and the package's DID document is
 * updated on-chain to point at it.
 */
import { isDidKey } from "./did.js";

export type Scope =
  | "publish.major"
  | "publish.minor"
  | "publish.patch"
  | "manage.maintainers"
  | "manage.delegation";

export type Maintainer = {
  /** did:key of the maintainer */
  did: string;
  /** optional human-readable alias */
  alias?: string;
  /** delegated scopes (a maintainer with only publish.patch cannot bump minor) */
  scopes: Scope[];
};

export type Manifest = {
  /** package name in the global namespace */
  name: string;
  /** canonical DID for the package itself */
  did: string;
  /** n-of-m signatures required to publish */
  threshold: number;
  /** maintainer set */
  maintainers: Maintainer[];
  /** optional Basenames record (e.g. `react.deplawb.eth`) */
  basenames?: string;
  /** SPDX license id */
  license?: string;
  /** short description */
  description?: string;
};

const SCOPE_LIST: ReadonlyArray<Scope> = [
  "publish.major",
  "publish.minor",
  "publish.patch",
  "manage.maintainers",
  "manage.delegation"
];

/** Validate and return the manifest; throws with a descriptive error on failure. */
export function validateManifest(m: Manifest): Manifest {
  if (!m.name || typeof m.name !== "string") throw new Error("manifest.name required");
  if (!isDidKey(m.did)) throw new Error("manifest.did must be a valid did:key");
  if (!Array.isArray(m.maintainers) || m.maintainers.length === 0) {
    throw new Error("manifest.maintainers must be non-empty");
  }
  if (m.threshold < 1 || m.threshold > m.maintainers.length) {
    throw new Error(`manifest.threshold out of range: ${m.threshold} / ${m.maintainers.length}`);
  }
  const seen = new Set<string>();
  for (const mt of m.maintainers) {
    if (!isDidKey(mt.did)) throw new Error(`maintainer.did is not a valid did:key: ${mt.did}`);
    if (seen.has(mt.did)) throw new Error(`duplicate maintainer did: ${mt.did}`);
    seen.add(mt.did);
    if (!Array.isArray(mt.scopes) || mt.scopes.length === 0) {
      throw new Error(`maintainer ${mt.did} has no scopes`);
    }
    for (const s of mt.scopes) {
      if (!SCOPE_LIST.includes(s)) throw new Error(`unknown scope: ${s}`);
    }
  }
  return m;
}

/** Parse a manifest from a JSON string and validate it. */
export function parseManifest(json: string): Manifest {
  const parsed = JSON.parse(json) as Manifest;
  return validateManifest(parsed);
}

/** Determines whether a maintainer is authorised to publish a given semver bump. */
export function canPublish(
  maintainer: Maintainer,
  bump: "major" | "minor" | "patch"
): boolean {
  const need = `publish.${bump}` as Scope;
  // publish.major implies minor and patch; publish.minor implies patch.
  if (maintainer.scopes.includes(need)) return true;
  if (bump === "patch" && maintainer.scopes.some((s) => s === "publish.minor" || s === "publish.major")) return true;
  if (bump === "minor" && maintainer.scopes.includes("publish.major")) return true;
  return false;
}

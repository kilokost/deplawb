/**
 * Minimal IPFS HTTP-gateway client.
 *
 * No pin service credentials are required to operate on mainnet — published
 * content is fetched from any public gateway by CID. The list below covers
 * the major public providers; the client races them and returns the first
 * success.
 *
 * For high-throughput operation, point at a private gateway or a self-run
 * Kubo node via `customGateways`.
 */

/** Default public gateways. Order matters — earlier entries are tried first. */
export const DEFAULT_GATEWAYS = [
  "https://ipfs.io",
  "https://w3s.link",
  "https://dweb.link",
  "https://cf-ipfs.com",
  "https://4everland.io"
] as const;

export type FetchOptions = {
  /** Override the default gateway list. */
  gateways?: readonly string[];
  /** Per-gateway timeout, ms (default 15_000). */
  timeoutMs?: number;
  /** AbortSignal to cancel all in-flight requests. */
  signal?: AbortSignal;
};

/** Fetch raw bytes by CID, racing across gateways. Rejects only if all fail. */
export async function fetchByCid(cid: string, opts: FetchOptions = {}): Promise<Uint8Array> {
  const gws = opts.gateways ?? DEFAULT_GATEWAYS;
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const errors: string[] = [];

  // Race: first successful response wins.
  const attempts = gws.map(async (gw) => {
    const ctrl = new AbortController();
    if (opts.signal) opts.signal.addEventListener("abort", () => ctrl.abort());
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${gw}/ipfs/${cid}`, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`${gw} → HTTP ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    } finally {
      clearTimeout(t);
    }
  });

  try {
    return await Promise.any(attempts);
  } catch (e) {
    if (e instanceof AggregateError) {
      for (const err of e.errors) errors.push(String(err));
    }
    throw new Error(`all gateways failed for ${cid}: ${errors.join(" | ")}`);
  }
}

export type GatewayCheck = {
  gateway: string;
  ok: boolean;
  status?: number;
  latencyMs?: number;
};

/** HEAD-check every gateway for a given CID. Useful for pin-status diagnostics. */
export async function pinStatus(cid: string, opts: FetchOptions = {}): Promise<GatewayCheck[]> {
  const gws = opts.gateways ?? DEFAULT_GATEWAYS;
  const timeoutMs = opts.timeoutMs ?? 8_000;
  return Promise.all(
    gws.map(async (gw) => {
      const start = Date.now();
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(`${gw}/ipfs/${cid}`, { method: "HEAD", signal: ctrl.signal });
        return { gateway: gw, ok: res.ok, status: res.status, latencyMs: Date.now() - start };
      } catch {
        return { gateway: gw, ok: false, latencyMs: Date.now() - start };
      } finally {
        clearTimeout(t);
      }
    })
  );
}

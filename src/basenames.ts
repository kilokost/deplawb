/**
 * Resolve human-readable Basenames to package DIDs via Base L2.
 *
 *   react.deplawb.eth  →  did:key:z6Mk…
 *
 * Resolution flow:
 *   1. namehash() the name per EIP-137
 *   2. call L2Resolver.text(node, "did") on Base mainnet
 *   3. validate the returned string is a did:key
 *
 * The L2 resolver address is configurable; the constant below points at the
 * canonical Basenames resolver on Base mainnet.
 *
 * Reference docs:
 *   • EIP-137 (ENS): https://eips.ethereum.org/EIPS/eip-137
 *   • Basenames:     https://www.base.org/names
 */
import { createPublicClient, http, namehash } from "viem";
import { base } from "viem/chains";
import { isDidKey } from "./did.js";

/** Canonical Basenames L2 Resolver on Base mainnet. */
export const BASENAMES_L2_RESOLVER = "0xC6d566A56A1aFf6508b41f6c90ff131615583BCD" as const;

/** Public Base mainnet RPC. Override for private RPCs. */
export const DEFAULT_BASE_RPC = "https://mainnet.base.org" as const;

export type ResolveOpts = {
  /** Override RPC URL (default: https://mainnet.base.org) */
  rpcUrl?: string;
  /** Override resolver contract address */
  resolver?: `0x${string}`;
};

const RESOLVER_ABI = [
  {
    type: "function",
    name: "text",
    stateMutability: "view",
    inputs: [
      { type: "bytes32", name: "node" },
      { type: "string", name: "key" }
    ],
    outputs: [{ type: "string" }]
  }
] as const;

function getClient(opts: ResolveOpts) {
  return createPublicClient({
    chain: base,
    transport: http(opts.rpcUrl ?? DEFAULT_BASE_RPC)
  });
}

/**
 * Resolve an ENS name on Base L2 to the package's canonical DID.
 *
 * Throws if no `did` text record exists or its value is not a valid did:key.
 */
export async function resolveDid(name: string, opts: ResolveOpts = {}): Promise<string> {
  const client = getClient(opts);
  const node = namehash(name);
  const did = (await client.readContract({
    address: opts.resolver ?? BASENAMES_L2_RESOLVER,
    abi: RESOLVER_ABI,
    functionName: "text",
    args: [node, "did"]
  })) as string;
  if (!did) throw new Error(`no did text record for ${name}`);
  if (!isDidKey(did)) throw new Error(`text record for ${name} is not a did:key: ${did}`);
  return did;
}

/**
 * Read any arbitrary text record under the namehash. Use this to look up
 * `manifest` (pointer to the deplawb.json CID), `mirror`, or custom keys.
 */
export async function resolveText(
  name: string,
  key: string,
  opts: ResolveOpts = {}
): Promise<string | null> {
  const client = getClient(opts);
  const node = namehash(name);
  const value = (await client.readContract({
    address: opts.resolver ?? BASENAMES_L2_RESOLVER,
    abi: RESOLVER_ABI,
    functionName: "text",
    args: [node, key]
  })) as string;
  return value === "" ? null : value;
}

/** Get current Base mainnet block height + gas price. Useful for liveness probes. */
export async function getChainStatus(opts: ResolveOpts = {}): Promise<{
  block: bigint;
  gasGwei: number;
}> {
  const client = getClient(opts);
  const [block, gas] = await Promise.all([client.getBlockNumber(), client.getGasPrice()]);
  return { block, gasGwei: Number(gas) / 1e9 };
}

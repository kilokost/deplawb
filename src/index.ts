export * from "./keys.js";
export * from "./did.js";
export * from "./cid.js";
export * from "./ref.js";
export * from "./manifest.js";
export * from "./ucan.js";
export * from "./encoding.js";

export {
  fetchByCid,
  pinStatus,
  DEFAULT_GATEWAYS,
  type FetchOptions,
  type GatewayCheck
} from "./ipfs.js";

export {
  resolveDid,
  resolveText,
  getChainStatus,
  BASENAMES_L2_RESOLVER,
  DEFAULT_BASE_RPC,
  type ResolveOpts
} from "./basenames.js";

export const VERSION = "0.1.0";

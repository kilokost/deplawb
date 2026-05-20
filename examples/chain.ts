/**
 * Example: read live Base mainnet state — block height + gas price.
 * Uses the public Base RPC. No API key required.
 *
 *   pnpm tsx examples/chain.ts
 */
import { getChainStatus, pinStatus } from "../src/index.js";

async function main() {
  const { block, gasGwei } = await getChainStatus();
  console.log(`base mainnet · block ${block.toString()}`);
  console.log(`             · gas   ${gasGwei.toFixed(6)} gwei`);

  // Probe a known CID across public gateways.
  const cid = "bafkreib7smnbqfsybiaftgtfsoo5fk6tuuhetw3vbavjmyzlh3a23btsam";
  console.log(`\nipfs · pin status for ${cid}`);
  const checks = await pinStatus(cid);
  for (const c of checks) {
    const mark = c.ok ? "✓" : "✗";
    console.log(`  ${mark}  ${c.gateway.padEnd(28)} ${c.status ?? "—"}  ${c.latencyMs}ms`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

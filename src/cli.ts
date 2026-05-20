#!/usr/bin/env node
/**
 * `deplawb` — command-line entry point.
 *
 * Subcommands:
 *   keygen                          generate a fresh ed25519 keypair
 *   did <publicKeyHex>              encode a 32-byte hex public key as did:key
 *   resolve <name>                  resolve a Basenames record on Base L2 → did
 *   chain-status                    block height and gas on Base mainnet
 *   cid <file>                      compute the CIDv1 for a file
 *   sign <ref.json> <secretKeyHex>  produce a SignedRefUpdate
 *   verify <manifest> <ref> <tar>   run the full install verification
 *   pin-status <cid>                HEAD-check each public gateway for a CID
 *   version                         print version
 *
 * The CLI is intentionally minimal — install pipelines call into the library.
 */
import { readFile } from "node:fs/promises";
import { argv, exit, stdout, stderr } from "node:process";
import { generateKeyPair, publicKeyFromSecret } from "./keys.js";
import { publicKeyToDid } from "./did.js";
import { bytesToHex, hexToBytes } from "./encoding.js";
import { bytesToCidString } from "./cid.js";
import { resolveDid, getChainStatus } from "./basenames.js";
import { pinStatus } from "./ipfs.js";
import { decodeRefUpdate, encodeRefUpdate, signRefUpdate, type RefUpdatePayload } from "./ref.js";
import { parseManifest } from "./manifest.js";
import { verifyInstall, formatReport } from "./verify.js";
import { VERSION } from "./index.js";

type Cmd = (args: string[]) => Promise<number> | number;

const COMMANDS: Record<string, Cmd> = {
  keygen: cmdKeygen,
  did: cmdDid,
  resolve: cmdResolve,
  "chain-status": cmdChainStatus,
  cid: cmdCid,
  sign: cmdSign,
  verify: cmdVerify,
  "pin-status": cmdPinStatus,
  version: () => {
    stdout.write(`deplawb ${VERSION}\n`);
    return 0;
  },
  help: () => {
    stdout.write(HELP);
    return 0;
  }
};

const HELP = `\
deplawb ${VERSION}

usage: deplawb <command> [...args]

protocol:
  keygen                              generate an ed25519 keypair (hex)
  did    <publicKeyHex>               encode a public key as did:key
  cid    <path>                       CIDv1 (raw, sha2-256) for a file
  sign   <payload.json> <secretHex>   sign a ref-update payload
  verify <manifest> <ref> <tarball>   end-to-end install verification

network (Base mainnet · no API keys):
  resolve       <name>                Basenames → did:key (e.g. react.deplawb.eth)
  chain-status                        block height + gas on Base
  pin-status    <cid>                 probe public IPFS gateways for a CID

misc:
  version                             print version
  help                                this text
`;

async function main(): Promise<void> {
  const [, , name, ...rest] = argv;
  if (!name || name === "-h" || name === "--help") {
    stdout.write(HELP);
    exit(0);
  }
  const cmd = COMMANDS[name];
  if (!cmd) {
    stderr.write(`unknown command: ${name}\n\n` + HELP);
    exit(1);
  }
  try {
    const code = await cmd(rest);
    exit(code ?? 0);
  } catch (e) {
    stderr.write(`error: ${(e as Error).message}\n`);
    exit(1);
  }
}

function cmdKeygen(): number {
  const kp = generateKeyPair();
  const did = publicKeyToDid(kp.publicKey);
  stdout.write(
    [
      `secretKey  ${bytesToHex(kp.secretKey)}`,
      `publicKey  ${bytesToHex(kp.publicKey)}`,
      `did        ${did}`,
      ""
    ].join("\n")
  );
  stderr.write("warning: secret key printed to stdout — store it securely.\n");
  return 0;
}

function cmdDid(args: string[]): number {
  const hex = args[0];
  if (!hex) throw new Error("usage: deplawb did <publicKeyHex>");
  const pk = hexToBytes(hex);
  if (pk.length !== 32) throw new Error("public key must be 32 bytes");
  stdout.write(publicKeyToDid(pk) + "\n");
  return 0;
}

async function cmdResolve(args: string[]): Promise<number> {
  const name = args[0];
  if (!name) throw new Error("usage: deplawb resolve <name>");
  const did = await resolveDid(name);
  stdout.write(did + "\n");
  return 0;
}

async function cmdChainStatus(): Promise<number> {
  const { block, gasGwei } = await getChainStatus();
  stdout.write(`block      ${block.toString()}\n`);
  stdout.write(`gas-gwei   ${gasGwei.toFixed(6)}\n`);
  return 0;
}

async function cmdCid(args: string[]): Promise<number> {
  const path = args[0];
  if (!path) throw new Error("usage: deplawb cid <path>");
  const bytes = new Uint8Array(await readFile(path));
  stdout.write((await bytesToCidString(bytes)) + "\n");
  return 0;
}

async function cmdSign(args: string[]): Promise<number> {
  const [payloadPath, hex] = args;
  if (!payloadPath || !hex) throw new Error("usage: deplawb sign <payload.json> <secretHex>");
  const payload = JSON.parse(await readFile(payloadPath, "utf8")) as RefUpdatePayload;
  const sk = hexToBytes(hex);
  if (sk.length !== 32) throw new Error("secret key must be 32 bytes");
  const pk = publicKeyFromSecret(sk);
  const did = publicKeyToDid(pk);
  const signed = signRefUpdate(payload, sk, did);
  stdout.write(encodeRefUpdate(signed) + "\n");
  return 0;
}

async function cmdVerify(args: string[]): Promise<number> {
  const [manifestPath, refPath, tarballPath, expectedCid] = args;
  if (!manifestPath || !refPath || !tarballPath) {
    throw new Error("usage: deplawb verify <manifest> <ref> <tarball> [expectedCid]");
  }
  const manifest = parseManifest(await readFile(manifestPath, "utf8"));
  const ref = decodeRefUpdate(await readFile(refPath, "utf8"));
  const tarball = new Uint8Array(await readFile(tarballPath));
  const expected = expectedCid ?? ref.payload.cid;
  const result = await verifyInstall({ manifest, refUpdate: ref, tarball, expectedCid: expected });
  stdout.write(formatReport(result) + "\n");
  return result.ok ? 0 : 1;
}

async function cmdPinStatus(args: string[]): Promise<number> {
  const cid = args[0];
  if (!cid) throw new Error("usage: deplawb pin-status <cid>");
  const checks = await pinStatus(cid);
  for (const c of checks) {
    const mark = c.ok ? "✓" : "✗";
    const status = c.status ? String(c.status) : "—";
    const lat = c.latencyMs !== undefined ? `${c.latencyMs}ms` : "";
    stdout.write(`  ${mark}  ${c.gateway.padEnd(28)} ${status.padEnd(4)} ${lat}\n`);
  }
  return checks.some((c) => c.ok) ? 0 : 1;
}

void main();

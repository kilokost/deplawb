import { describe, expect, it } from "vitest";
import { generateKeyPair } from "../src/keys.js";
import { publicKeyToDid } from "../src/did.js";
import {
  encodeUcan,
  hasCapability,
  issueUcan,
  verifyDelegationChain,
  verifyUcan,
  type Capability,
  type UcanPayload
} from "../src/ucan.js";

function nowSec() { return Math.floor(Date.now() / 1000); }

describe("UCAN", () => {
  it("issues and verifies a fresh token", () => {
    const issuer = generateKeyPair();
    const audience = generateKeyPair();
    const payload: UcanPayload = {
      iss: publicKeyToDid(issuer.publicKey),
      aud: publicKeyToDid(audience.publicKey),
      exp: nowSec() + 3600,
      att: [{ with: "deplawb:pkg:react", can: "publish/minor" }],
      prf: []
    };
    const token = issueUcan(payload, issuer.secretKey);
    expect(verifyUcan(token)).toBe(true);
  });

  it("rejects an expired token", () => {
    const kp = generateKeyPair();
    const payload: UcanPayload = {
      iss: publicKeyToDid(kp.publicKey),
      aud: publicKeyToDid(generateKeyPair().publicKey),
      exp: nowSec() - 10,
      att: [],
      prf: []
    };
    const token = issueUcan(payload, kp.secretKey);
    expect(verifyUcan(token)).toBe(false);
  });

  it("rejects a token whose payload has been mutated", () => {
    const kp = generateKeyPair();
    const payload: UcanPayload = {
      iss: publicKeyToDid(kp.publicKey),
      aud: publicKeyToDid(generateKeyPair().publicKey),
      exp: nowSec() + 600,
      att: [{ with: "deplawb:pkg:react", can: "publish/patch" }],
      prf: []
    };
    const token = issueUcan(payload, kp.secretKey);
    const tampered = {
      ...token,
      payload: { ...token.payload, att: [{ with: "deplawb:pkg:react", can: "publish/major" } as Capability] }
    };
    expect(verifyUcan(tampered)).toBe(false);
  });

  it("major implies minor and patch; minor implies patch", () => {
    const kp = generateKeyPair();
    const issDid = publicKeyToDid(kp.publicKey);
    const audDid = publicKeyToDid(generateKeyPair().publicKey);
    const token = issueUcan(
      {
        iss: issDid,
        aud: audDid,
        exp: nowSec() + 3600,
        att: [{ with: "deplawb:pkg:react", can: "publish/major" }],
        prf: []
      },
      kp.secretKey
    );
    expect(hasCapability(token, { with: "deplawb:pkg:react", can: "publish/minor" })).toBe(true);
    expect(hasCapability(token, { with: "deplawb:pkg:react", can: "publish/patch" })).toBe(true);
    expect(hasCapability(token, { with: "deplawb:pkg:react", can: "publish/major" })).toBe(true);
  });

  it("publish/* covers any publish action", () => {
    const kp = generateKeyPair();
    const t = issueUcan(
      {
        iss: publicKeyToDid(kp.publicKey),
        aud: publicKeyToDid(generateKeyPair().publicKey),
        exp: nowSec() + 60,
        att: [{ with: "deplawb:pkg:react", can: "publish/*" }],
        prf: []
      },
      kp.secretKey
    );
    expect(hasCapability(t, { with: "deplawb:pkg:react", can: "publish/major" })).toBe(true);
    expect(hasCapability(t, { with: "deplawb:pkg:react", can: "publish/minor" })).toBe(true);
  });

  it("validates a 2-link delegation chain", () => {
    const owner = generateKeyPair();
    const ci = generateKeyPair();
    const agent = generateKeyPair();
    const ownerDid = publicKeyToDid(owner.publicKey);
    const ciDid = publicKeyToDid(ci.publicKey);
    const agentDid = publicKeyToDid(agent.publicKey);

    // Owner → CI: publish/minor
    const root = issueUcan(
      {
        iss: ownerDid,
        aud: ciDid,
        exp: nowSec() + 86400,
        att: [{ with: "deplawb:pkg:react", can: "publish/minor" }],
        prf: []
      },
      owner.secretKey
    );

    // CI → Agent: publish/patch (attenuated)
    const delegated = issueUcan(
      {
        iss: ciDid,
        aud: agentDid,
        exp: nowSec() + 3600,
        att: [{ with: "deplawb:pkg:react", can: "publish/patch" }],
        prf: [encodeUcan(root)]
      },
      ci.secretKey
    );

    expect(verifyDelegationChain(delegated, ownerDid)).toBe(true);
  });

  it("rejects a chain that escalates privileges", () => {
    const owner = generateKeyPair();
    const ci = generateKeyPair();
    const ownerDid = publicKeyToDid(owner.publicKey);
    const ciDid = publicKeyToDid(ci.publicKey);

    // Owner only grants patch.
    const root = issueUcan(
      {
        iss: ownerDid,
        aud: ciDid,
        exp: nowSec() + 86400,
        att: [{ with: "deplawb:pkg:react", can: "publish/patch" }],
        prf: []
      },
      owner.secretKey
    );

    // CI tries to grant itself major (escalation).
    const escalated = issueUcan(
      {
        iss: ciDid,
        aud: ciDid,
        exp: nowSec() + 3600,
        att: [{ with: "deplawb:pkg:react", can: "publish/major" }],
        prf: [encodeUcan(root)]
      },
      ci.secretKey
    );
    expect(verifyDelegationChain(escalated, ownerDid)).toBe(false);
  });
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { adoptingPlatform } from "../src/lib/platform-registration";
import { digest, DeliveryError, verifyLaunch, verifyDeliveryCommand, verifyHandoffStatus } from "../src/lib/handoff-auth";
import { resolveVerificationTrust, verifyLaunchWithIdentity, verifyDeliveryCommandWithIdentity,
  verifyHandoffStatusWithIdentity } from "../src/lib/prime-identity";

const pair = generateKeyPairSync("ed25519");
const raw = pair.publicKey.export({ format: "jwk" }).x!;
const origin = adoptingPlatform.origin;
const handoff = randomUUID();
const noFetch: typeof fetch = async () => { throw new Error("Parked path must not fetch"); };
function envelope(typ = "VEX-LAUNCH", issuer = origin) {
  const now = Math.floor(Date.now() / 1000);
  const claims = typ === "VEX-LAUNCH"
    ? { handoff_id: handoff, aud: "512-handshake", iat: now, exp: now + 1800, jti: randomUUID(),
      return_destination: `${issuer}/api/vex/worksheet/handoffs/${handoff}/return` }
    : { handoff_id: handoff, aud: "512-handshake", iss: issuer, iat: now, exp: now + 120, jti: randomUUID() };
  const h = Buffer.from(JSON.stringify({ alg: "EdDSA", typ, kid: adoptingPlatform.launchKeyId })).toString("base64url");
  const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${h}.${p}.${sign(null, Buffer.from(`${h}.${p}`), pair.privateKey).toString("base64url")}`;
}
async function cleanConfiguration(run: () => Promise<void>) {
  const names = ["VEX_PRIME_URL", "VEX_PRIME_RETURN_ORIGIN", "VEX_PRIME_LAUNCH_PUBLIC_KEY"] as const;
  const before = names.map(name => process.env[name]);
  try {
    names.forEach(name => { delete process.env[name]; });
    await run();
  } finally {
    names.forEach((name, i) => {
      if (before[i] === undefined) delete process.env[name]; else process.env[name] = before[i];
    });
  }
}
test("registered public-key bytes match the operator's read-back fingerprint", () => {
  assert.equal(Buffer.from(adoptingPlatform.publicKey, "base64url").length, 32);
  assert.equal(digest(Buffer.from(adoptingPlatform.publicKey, "base64url")).slice(0, 16), adoptingPlatform.fingerprint);
  assert.ok(Object.isFrozen(adoptingPlatform));
});
test("no typed key or origin is required; the registered platform supplies trust", async () => {
  assert.deepEqual(await resolveVerificationTrust({}, noFetch),
    { origin, key: adoptingPlatform.publicKey });
});
test("matching configured claims are accepted without fetching or modifying configuration", async () => {
  const config = { VEX_PRIME_RETURN_ORIGIN: origin, VEX_PRIME_LAUNCH_PUBLIC_KEY: adoptingPlatform.publicKey,
    VEX_PRIME_URL: "https://unreachable.example.org" };
  const before = JSON.stringify(config);
  assert.deepEqual(await resolveVerificationTrust(config, noFetch), { origin, key: adoptingPlatform.publicKey });
  assert.equal(JSON.stringify(config), before);
});
test("a conflicting configured origin refuses with 503, field name and both values", async () => {
  const wrong = "https://wrong.example.org";
  await assert.rejects(resolveVerificationTrust({ VEX_PRIME_RETURN_ORIGIN: wrong }, noFetch),
    e => e instanceof DeliveryError && e.status === 503 && e.message.includes("VEX_PRIME_RETURN_ORIGIN")
      && e.message.includes(wrong) && e.message.includes(origin));
});
test("a conflicting configured key refuses with 503 and both fingerprints", async () => {
  const fp = digest(Buffer.from(raw, "base64url")).slice(0, 16);
  await assert.rejects(resolveVerificationTrust({ VEX_PRIME_LAUNCH_PUBLIC_KEY: raw }, noFetch),
    e => e instanceof DeliveryError && e.status === 503 && e.message.includes("VEX_PRIME_LAUNCH_PUBLIC_KEY")
      && e.message.includes(fp) && e.message.includes(adoptingPlatform.fingerprint));
});
test("explicit empty or malformed pins are disagreement, not a silent bypass", async () => {
  for (const config of [{ VEX_PRIME_RETURN_ORIGIN: "" }, { VEX_PRIME_LAUNCH_PUBLIC_KEY: "" },
    { VEX_PRIME_LAUNCH_PUBLIC_KEY: "malformed" }, { VEX_PRIME_RETURN_ORIGIN: `${origin}/` }]) {
    await assert.rejects(resolveVerificationTrust(config, noFetch), e => e instanceof DeliveryError && e.status === 503);
  }
});
test("registration bypasses a set VEX_PRIME_URL and makes no network request", async () => {
  assert.deepEqual(await resolveVerificationTrust({ VEX_PRIME_URL: "not even a URL" }, noFetch),
    { origin, key: adoptingPlatform.publicKey });
});
test("configuration disagreement is checked afresh, including after a prior successful resolution", async () => {
  const config = { VEX_PRIME_RETURN_ORIGIN: origin };
  await resolveVerificationTrust(config, noFetch);
  config.VEX_PRIME_RETURN_ORIGIN = "https://changed.example.org";
  await assert.rejects(resolveVerificationTrust(config, noFetch), /VEX_PRIME_RETURN_ORIGIN mismatch/);
});
for (const purpose of ["launch", "command", "status"] as const) {
  test(`actual registered-key ${purpose} wrapper rejects an envelope signed with a wrong key (401)`, async () =>
    cleanConfiguration(async () => {
      const previous = globalThis.fetch;
      globalThis.fetch = noFetch;
      try {
        const token = envelope(purpose === "launch" ? "VEX-LAUNCH"
          : purpose === "command" ? "VEX-DELIVERY-COMMAND" : "VEX-HANDOFF-STATUS");
        await assert.rejects(purpose === "launch" ? verifyLaunchWithIdentity(token)
          : purpose === "command" ? verifyDeliveryCommandWithIdentity(token, handoff, origin)
          : verifyHandoffStatusWithIdentity(token, handoff, origin),
        e => e instanceof DeliveryError && e.status === 401);
      } finally { globalThis.fetch = previous; }
    }));
  test(`unchanged ${purpose} verifier accepts an ephemeral sign/verify self-test and rejects a signed wrong origin`, () => {
    // This proves the verifier, NOT possession of PRIME's private launch key.
    const options = { key: raw, origin };
    if (purpose === "launch") {
      assert.equal(verifyLaunch(envelope(), options).handoff_id, handoff);
      assert.throws(() => verifyLaunch(envelope("VEX-LAUNCH", "https://wrong.example.org"), options),
        e => e instanceof DeliveryError && e.status === 401);
    } else {
      const verify = purpose === "command" ? verifyDeliveryCommand : verifyHandoffStatus;
      const typ = purpose === "command" ? "VEX-DELIVERY-COMMAND" : "VEX-HANDOFF-STATUS";
      assert.equal(verify(envelope(typ), handoff, origin, options).handoff_id, handoff);
      assert.throws(() => verify(envelope(typ, "https://wrong.example.org"), handoff, origin, options),
        e => e instanceof DeliveryError && e.status === 401);
      assert.throws(() => verify(envelope(typ), handoff, "https://wrong.example.org", options),
        e => e instanceof DeliveryError && e.status === 401);
    }
  });
}

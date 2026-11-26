import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { digest, verifyLaunch, verifyDeliveryCommand, verifyHandoffStatus, DeliveryError } from "../src/lib/handoff-auth";
import { resolvePrimeTrust } from "../src/lib/prime-identity";

const pair = generateKeyPairSync("ed25519");
const other = generateKeyPairSync("ed25519");
const raw = pair.publicKey.export({ format: "jwk" }).x!;
const alternate = other.publicKey.export({ format: "jwk" }).x!;
const origin = "https://prime.example.org";
const handoff = randomUUID();
const now = Math.floor(Date.now() / 1000);
const fp = (key: string) => digest(Buffer.from(key, "base64url")).slice(0, 16);
const page = (key = raw) => ({ origin, launch_key_id: "vex-prime-launch-1", key_state: "provisioned",
  public_key: key, fingerprint: fp(key) });
const config = { VEX_PRIME_URL: origin, VEX_PRIME_RETURN_ORIGIN: origin, VEX_PRIME_LAUNCH_PUBLIC_KEY: raw };
const mock = (value: unknown): typeof fetch => async () => Response.json(value);
function envelope(typ = "VEX-LAUNCH") {
  const claims = typ === "VEX-LAUNCH"
    ? { handoff_id: handoff, aud: "512-handshake", iat: now, exp: now + 1800, jti: randomUUID(),
      return_destination: `${origin}/api/vex/worksheet/handoffs/${handoff}/return` }
    : { handoff_id: handoff, aud: "512-handshake", iss: origin, iat: now, exp: now + 120, jti: randomUUID() };
  const h = Buffer.from(JSON.stringify({ alg: "EdDSA", kid: "vex-prime-launch-1", typ })).toString("base64url");
  const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${h}.${p}.${sign(null, Buffer.from(`${h}.${p}`), pair.privateKey).toString("base64url")}`;
}

test("(a) matching fetched identity/configuration permits cryptographic verification without rewriting configuration", async () => {
  const before = JSON.stringify(config);
  const trust = await resolvePrimeTrust(config, async (url, options) => {
    assert.equal(url, `${origin}/api/platform/identity`);
    assert.equal(options?.redirect, "error");
    assert.equal(options?.cache, "no-store");
    return Response.json(page());
  });
  assert.equal(verifyLaunch(envelope(), trust).handoff_id, handoff);
  assert.equal(JSON.stringify(config), before);
});
test("(b) origin mismatch refuses and names VEX_PRIME_RETURN_ORIGIN and both values", async () => {
  await assert.rejects(resolvePrimeTrust(config, mock({ ...page(), origin: "https://other.example.org" })),
    error => error instanceof DeliveryError && error.status === 503
      && error.message.includes("VEX_PRIME_RETURN_ORIGIN") && error.message.includes(origin)
      && error.message.includes("https://other.example.org"));
});
test("(c) key mismatch refuses and shows both correctly computed fingerprints", async () => {
  await assert.rejects(resolvePrimeTrust(config, mock(page(alternate))), error => error instanceof DeliveryError
    && error.message.includes("VEX_PRIME_LAUNCH_PUBLIC_KEY") && error.message.includes(fp(raw))
    && error.message.includes(fp(alternate)) && !error.message.includes(raw));
});
test("(d) unreachable endpoint refuses with plain unreachable reason", async () => {
  await assert.rejects(resolvePrimeTrust(config, async () => { throw new Error("network down"); }), /unreachable/);
});
test("(e) legacy pinned pair without URL verifies and makes no network request", async () => {
  const trust = await resolvePrimeTrust({ VEX_PRIME_RETURN_ORIGIN: origin, VEX_PRIME_LAUNCH_PUBLIC_KEY: raw },
    async () => { throw new Error("must not fetch"); });
  assert.equal(verifyLaunch(envelope(), trust).handoff_id, handoff);
});
test("(f) neither URL nor pinned pair refuses as not configured", async () => {
  const trust = await resolvePrimeTrust({}, async () => { throw new Error("must not fetch"); });
  assert.throws(() => verifyLaunch(envelope(), trust), /not configured/);
});
test("address alone supplies verified identity key and origin", async () => {
  const trust = await resolvePrimeTrust({ VEX_PRIME_URL: `${origin}/` }, mock(page()));
  assert.equal(verifyLaunch(envelope(), trust).handoff_id, handoff);
});
test("each configured pin remains authoritative independently", async () => {
  await assert.rejects(resolvePrimeTrust({ VEX_PRIME_URL: origin, VEX_PRIME_RETURN_ORIGIN: "https://wrong.example.org" },
    mock(page())), /VEX_PRIME_RETURN_ORIGIN mismatch/);
  await assert.rejects(resolvePrimeTrust({ VEX_PRIME_URL: origin, VEX_PRIME_LAUNCH_PUBLIC_KEY: alternate },
    mock(page())), /VEX_PRIME_LAUNCH_PUBLIC_KEY mismatch/);
});
test("malformed identity, key, fingerprint, kid and unprovisioned state all refuse", async () => {
  for (const value of [null, {}, { ...page(), public_key: "invalid" },
    { ...page(), fingerprint: "0000000000000000" }, { ...page(), launch_key_id: "wrong" },
    { ...page(), key_state: "not_provisioned" }]) {
    await assert.rejects(resolvePrimeTrust(config, mock(value)), /malformed/);
  }
  await assert.rejects(resolvePrimeTrust(config, async () => new Response("{invalid")), /malformed/);
});
test("non-success response, malformed address, foreign origin and oversized page refuse", async () => {
  await assert.rejects(resolvePrimeTrust(config, async () => new Response("", { status: 503 })), /unreachable/);
  await assert.rejects(resolvePrimeTrust({ VEX_PRIME_URL: "http://prime.example.org" }), /malformed/);
  await assert.rejects(resolvePrimeTrust({ VEX_PRIME_URL: origin },
    mock({ ...page(), origin: "https://foreign.example.org" })), /VEX_PRIME_URL origin mismatch/);
  await assert.rejects(resolvePrimeTrust(config, mock({ ...page(), padding: " ".repeat(32768) })), /malformed/);
});
test("parked fetch path re-fetches before each launch, command and status verification and rejects rotation", async () => {
  const previousFetch = globalThis.fetch;
  const names = ["VEX_PRIME_URL", "VEX_PRIME_RETURN_ORIGIN", "VEX_PRIME_LAUNCH_PUBLIC_KEY"] as const;
  const before = names.map(name => process.env[name]);
  let calls = 0;
  let response = page();
  try {
    for (const name of names) process.env[name] = config[name];
    globalThis.fetch = async () => { calls++; return Response.json(response); };
    verifyLaunch(envelope(), await resolvePrimeTrust());
    verifyDeliveryCommand(envelope("VEX-DELIVERY-COMMAND"), handoff, origin, await resolvePrimeTrust());
    verifyHandoffStatus(envelope("VEX-HANDOFF-STATUS"), handoff, origin, await resolvePrimeTrust());
    assert.equal(calls, 3);
    response = page(alternate);
    for (let n = 0; n < 3; n++) await assert.rejects(resolvePrimeTrust(), /fingerprint/);
    assert.equal(calls, 6);
    assert.equal(process.env.VEX_PRIME_LAUNCH_PUBLIC_KEY, raw);
  } finally {
    globalThis.fetch = previousFetch;
    names.forEach((name, i) => {
      if (before[i] === undefined) delete process.env[name]; else process.env[name] = before[i];
    });
  }
});

import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign, verify } from "node:crypto";
import { readFile, mkdtemp, cp, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { compileBindRecord, CORE_FIELDS, computeKernelProfileChecksum, DEFAULT_PROFILE_ID, DEFAULT_PROFILE_VERSION, KERNEL_BUILD_FINGERPRINT, KERNEL_IDENTITY_HASH } from "@workspace/kernel-512";
import { digest, verifyLaunch, verifyDeliveryCommand, verifyHandoffStatus, signReturn } from "../src/lib/handoff-auth";
import { serviceIdentity } from "../src/lib/service-identity";
import { generateDocuments, type Snapshot } from "../src/lib/agreement-documents";
import { returnBody, deliver, BACKOFF } from "../src/lib/return-delivery";
import { storeArtifact, readArtifact } from "../src/lib/agreement-storage";
import { adoptingPlatform, PlatformRegistrationConflict } from "../src/lib/platform-registration";

const keys = generateKeyPairSync("ed25519"), attacker = generateKeyPairSync("ed25519");
const publicRaw = keys.publicKey.export({ format: "jwk" }).x!;
const origin = "https://prime.example.org";
const handoff = randomUUID(), delivery = randomUUID();
const claims = { handoff_id: handoff, return_destination: `${origin}/api/vex/worksheet/handoffs/${handoff}/return`,
  aud: "512-handshake", iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+1800, jti: randomUUID() };
function launch(data = claims, key = keys.privateKey) {
  const h = Buffer.from(JSON.stringify({ alg: "EdDSA", typ: "VEX-LAUNCH", kid: "vex-prime-launch-1" })).toString("base64url");
  const p = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${h}.${p}.${sign(null, Buffer.from(`${h}.${p}`), key).toString("base64url")}`;
}
const options = { key: publicRaw, origin };
function configured(values: Record<string, string | undefined>, run: () => void) {
  const original = Object.fromEntries(Object.keys(values).map(k => [k, process.env[k]]));
  try {
    for (const [k, v] of Object.entries(values)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
    run();
  } finally {
    for (const [k, v] of Object.entries(original)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
}
test("identity reports absent persistent key and base URL honestly", () => configured({
  HANDSHAKE_RETURN_PRIVATE_KEY: undefined, HANDSHAKE_PUBLIC_BASE_URL: undefined,
}, () => {
  const identity = serviceIdentity();
  assert.equal(identity.key_state, "not_provisioned");
  assert.equal(identity.public_key, null);
  assert.equal(identity.fingerprint, null);
  assert.equal(identity.base_url, null);
  assert.equal(identity.base_url_state, "not_configured");
  assert.equal(identity.kernel_version, "512-kernel/1.3.3");
  assert.equal(identity.kernel_pin, "7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5");
}));
test("identity serves only persistent key public material and reproducible fingerprint", () => configured({
  HANDSHAKE_RETURN_PRIVATE_KEY: keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  HANDSHAKE_PUBLIC_BASE_URL: "https://handshake.example.org/",
}, () => {
  const a = serviceIdentity(), b = serviceIdentity();
  assert.deepEqual(a, b);
  assert.equal(a.public_key, publicRaw);
  assert.equal(a.fingerprint, digest(Buffer.from(publicRaw, "base64url")).slice(0, 16));
  assert.equal(a.key_state, "provisioned");
  assert.equal(a.return_key_id, "512-handshake-return-1");
  assert.equal(a.base_url, "https://handshake.example.org");
  assert.ok(!JSON.stringify(a).includes("PRIVATE"));
}));
test("invalid identity configuration serves no key and no unsafe base URL", () => {
  for (const pem of ["invalid", generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }).toString()]) {
    configured({ HANDSHAKE_RETURN_PRIVATE_KEY: pem, HANDSHAKE_PUBLIC_BASE_URL: "https://user:pass@example.org" }, () => {
      const a = serviceIdentity();
      assert.equal(a.key_state, "invalid");
      assert.equal(a.public_key, null);
      assert.equal(a.fingerprint, null);
      assert.equal(a.base_url_state, "invalid");
      assert.equal(a.base_url, null);
    });
  }
});
test("missing persistent signing key refuses with 503 and never generates a fallback", () => configured({
  HANDSHAKE_RETURN_PRIVATE_KEY: undefined,
}, () => {
  for (let i = 0; i < 2; i++) assert.throws(() => signReturn("{}", delivery),
    (e: any) => e.status === 503);
  assert.equal(process.env.HANDSHAKE_RETURN_PRIVATE_KEY, undefined);
  assert.equal(serviceIdentity().key_state, "not_provisioned");
}));
const commandData = () => {
  const now = Math.floor(Date.now()/1000);
  return { handoff_id: handoff, aud: "512-handshake", iss: origin, iat: now, exp: now+120, jti: randomUUID() };
};
function command(data = commandData(), key = keys.privateKey,
  header = { alg: "EdDSA", typ: "VEX-DELIVERY-COMMAND", kid: "vex-prime-launch-1" }) {
  const h = Buffer.from(JSON.stringify(header)).toString("base64url");
  const p = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${h}.${p}.${sign(null, Buffer.from(`${h}.${p}`), key).toString("base64url")}`;
}
function statusEnvelope(data = commandData(), key = keys.privateKey,
  header = { alg: "EdDSA", typ: "VEX-HANDOFF-STATUS", kid: "vex-prime-launch-1" }) {
  return command(data, key, header);
}
for (const purpose of ["launch", "command", "status"] as const) {
  test(`${purpose} trusts configured PRIME key and rejects it after configuration rotation`, () => configured({
    VEX_PRIME_LAUNCH_PUBLIC_KEY: publicRaw, VEX_PRIME_RETURN_ORIGIN: origin,
  }, () => {
    const token = purpose === "launch" ? launch() : purpose === "command" ? command() : statusEnvelope();
    const check = () => purpose === "launch" ? verifyLaunch(token)
      : purpose === "command" ? verifyDeliveryCommand(token, handoff, origin)
      : verifyHandoffStatus(token, handoff, origin);
    assert.doesNotThrow(check);
    process.env.VEX_PRIME_LAUNCH_PUBLIC_KEY = attacker.publicKey.export({ format: "jwk" }).x!;
    assert.throws(check, (e: any) => e.status === 401);
    const replacement = purpose === "launch" ? launch(claims, attacker.privateKey)
      : purpose === "command" ? command(commandData(), attacker.privateKey)
      : statusEnvelope(commandData(), attacker.privateKey);
    assert.doesNotThrow(() => purpose === "launch" ? verifyLaunch(replacement)
      : purpose === "command" ? verifyDeliveryCommand(replacement, handoff, origin)
      : verifyHandoffStatus(replacement, handoff, origin));
  }));
}
test("command and status trust the configured PRIME origin, not a code literal", () => configured({
  VEX_PRIME_LAUNCH_PUBLIC_KEY: publicRaw, VEX_PRIME_RETURN_ORIGIN: origin,
}, () => {
  const c = command(), s = statusEnvelope();
  assert.doesNotThrow(() => verifyDeliveryCommand(c, handoff, origin));
  assert.doesNotThrow(() => verifyHandoffStatus(s, handoff, origin));
  const replacement = "https://replacement-prime.example.org";
  process.env.VEX_PRIME_RETURN_ORIGIN = replacement;
  assert.throws(() => verifyDeliveryCommand(c, handoff, origin), (e: any) => e.status === 401);
  assert.throws(() => verifyHandoffStatus(s, handoff, origin), (e: any) => e.status === 401);
  assert.doesNotThrow(() => verifyDeliveryCommand(command({ ...commandData(), iss: replacement }), handoff, replacement));
  assert.doesNotThrow(() => verifyHandoffStatus(statusEnvelope({ ...commandData(), iss: replacement }), handoff, replacement));
}));
test("genuine status read verifies with PRIME launch key", () => {
  const c = commandData();
  assert.deepEqual(verifyHandoffStatus(statusEnvelope(c), handoff, origin, options), c);
});
test("forged status read rejected", () => assert.throws(() =>
  verifyHandoffStatus(statusEnvelope(commandData(), attacker.privateKey), handoff, origin, options)));
test("expired status read rejected", () => {
  const c = commandData();
  assert.throws(() => verifyHandoffStatus(statusEnvelope({ ...c, iat: c.iat-121, exp: c.exp-121 }), handoff, origin, options));
});
test("wrong-handoff status read rejected", () => assert.throws(() =>
  verifyHandoffStatus(statusEnvelope(), randomUUID(), origin, options)));
test("wrong status key identifier rejected", () => assert.throws(() =>
  verifyHandoffStatus(statusEnvelope(commandData(), keys.privateKey,
    { alg: "EdDSA", typ: "VEX-HANDOFF-STATUS", kid: "unknown" }), handoff, origin, options)));
test("status and command tokens are purpose-separated", () => {
  assert.throws(() => verifyHandoffStatus(command(), handoff, origin, options));
  assert.throws(() => verifyDeliveryCommand(statusEnvelope(), handoff, origin, options));
});
test("wrong status origin rejected", () => assert.throws(() =>
  verifyHandoffStatus(statusEnvelope(), handoff, "https://attacker.example", options)));
test("missing status origin rejected", () => assert.throws(() =>
  verifyHandoffStatus(statusEnvelope(), handoff, undefined, options)));
test("wrong signed status issuer rejected", () => assert.throws(() =>
  verifyHandoffStatus(statusEnvelope({ ...commandData(), iss: "https://attacker.example" }), handoff, origin, options)));
test("wrong status audience rejected", () => assert.throws(() =>
  verifyHandoffStatus(statusEnvelope({ ...commandData(), aud: "other" }), handoff, origin, options)));
test("status expiry above 120 seconds rejected", () => {
  const c = commandData();
  assert.throws(() => verifyHandoffStatus(statusEnvelope({ ...c, exp: c.iat+121 }), handoff, origin, options));
});
test("future status request rejected", () => {
  const c = commandData();
  assert.throws(() => verifyHandoffStatus(statusEnvelope({ ...c, iat: c.iat+60, exp: c.exp+60 }), handoff, origin, options));
});
test("missing status trust fails closed", () => assert.throws(() =>
  verifyHandoffStatus(statusEnvelope(), handoff, origin, { key: publicRaw, origin: "" }), /not configured/));
test("oversized status envelope rejected", () => assert.throws(() =>
  verifyHandoffStatus("a".repeat(8193), handoff, origin, options)));
test("genuine command verifies with PRIME launch public key", () => {
  const c = commandData();
  assert.deepEqual(verifyDeliveryCommand(command(c), handoff, origin, options), c);
});
test("forged command rejected", () => assert.throws(() =>
  verifyDeliveryCommand(command(commandData(), attacker.privateKey), handoff, origin, options), /Invalid/));
test("expired command rejected", () => {
  const c = commandData();
  assert.throws(() => verifyDeliveryCommand(command({ ...c, iat: c.iat-121, exp: c.exp-121 }), handoff, origin, options));
});
test("command expiry longer than 120 seconds rejected", () => {
  const c = commandData();
  assert.throws(() => verifyDeliveryCommand(command({ ...c, exp: c.iat+121 }), handoff, origin, options));
});
test("future command rejected", () => {
  const c = commandData();
  assert.throws(() => verifyDeliveryCommand(command({ ...c, iat: c.iat+60, exp: c.exp+60 }), handoff, origin, options));
});
test("wrong-handoff command rejected", () => assert.throws(() =>
  verifyDeliveryCommand(command(), randomUUID(), origin, options)));
test("wrong-origin command rejected", () => assert.throws(() =>
  verifyDeliveryCommand(command(), handoff, "https://attacker.example", options)));
test("missing command Origin rejected", () => assert.throws(() =>
  verifyDeliveryCommand(command(), handoff, undefined, options)));
test("wrong signed issuer rejected", () => assert.throws(() =>
  verifyDeliveryCommand(command({ ...commandData(), iss: "https://attacker.example" }), handoff, origin, options)));
test("wrong command key identifier and token type rejected", () => {
  for (const header of [
    { alg: "EdDSA", typ: "VEX-DELIVERY-COMMAND", kid: "unknown" },
    { alg: "EdDSA", typ: "VEX-LAUNCH", kid: "vex-prime-launch-1" },
  ]) assert.throws(() => verifyDeliveryCommand(command(commandData(), keys.privateKey, header), handoff, origin, options));
});
test("wrong command audience rejected", () => assert.throws(() =>
  verifyDeliveryCommand(command({ ...commandData(), aud: "other" }), handoff, origin, options)));
test("missing command trust fails closed", () => assert.throws(() =>
  verifyDeliveryCommand(command(), handoff, origin, { key: publicRaw, origin: "" }), /not configured/));
test("genuine compact launch verifies", () => assert.deepEqual(verifyLaunch(launch(), options), claims));
test("forged launch rejected", () => assert.throws(() => verifyLaunch(launch(claims, attacker.privateKey), options), /Invalid/));
test("callback substitution rejected even if signed", () => assert.throws(() => verifyLaunch(launch({ ...claims, return_destination: "https://attacker.example/return" }), options)));
test("callback handoff substitution rejected", () => assert.throws(() => verifyLaunch(launch({ ...claims, return_destination: `${origin}/api/vex/worksheet/handoffs/${randomUUID()}/return` }), options)));
test("expired launch rejected", () => assert.throws(() => verifyLaunch(launch({ ...claims, iat: claims.iat-4000, exp: claims.exp-4000 }), options)));
test("wrong audience rejected", () => assert.throws(() => verifyLaunch(launch({ ...claims, aud: "other" }), options)));
test("missing trust fails closed", () => assert.throws(() => verifyLaunch(launch(), { key: publicRaw, origin: "" })));
test("raw body signing and key identifier", () => {
  const raw = '{"unicode":"café","spaces":  true}', h = signReturn(raw, delivery, keys.privateKey);
  assert.equal(h["X-VEX-Key-Id"], "512-handshake-return-1");
  assert.equal(h["X-VEX-Delivery-Id"], delivery);
  assert.match(h["X-VEX-Signature"], /^[A-Za-z0-9_-]+$/);
  assert.ok(verify(null, Buffer.from(raw), keys.publicKey, Buffer.from(h["X-VEX-Signature"], "base64url")));
  assert.ok(!verify(null, Buffer.from(raw+" "), keys.publicKey, Buffer.from(h["X-VEX-Signature"], "base64url")));
  assert.ok(!verify(null, Buffer.from(raw), attacker.publicKey, Buffer.from(h["X-VEX-Signature"], "base64url")));
});
for (const code of [408,429,500,503]) test(`HTTP ${code} is retryable`, async () => {
  const r = await deliver("{}", claims.return_destination, delivery, handoff, { key: keys.privateKey, fetcher: async () => new Response("", { status: code }) });
  assert.equal(r.retryable, true); assert.equal(r.filed, false);
});
for (const code of [301,400,401,404,409,422]) test(`HTTP ${code} is not automatically retried`, async () => {
  const r = await deliver("{}", claims.return_destination, delivery, handoff, { key: keys.privateKey, fetcher: async () => new Response("{}", { status: code }) });
  assert.equal(r.retryable, false); assert.equal(r.filed, false);
});
test("network failure retries and exact backoff", async () => {
  assert.deepEqual(BACKOFF, [60000,300000,900000,3600000]);
  assert.equal((await deliver("{}", claims.return_destination, delivery, handoff, { key: keys.privateKey, fetcher: async () => { throw new Error(); } })).retryable, true);
});
test("acknowledgment must match the delivery", async () => {
  const run = (body: object) => deliver("{}", claims.return_destination, delivery, handoff, {
    key: keys.privateKey, fetcher: async () => Response.json(body),
  });
  assert.equal((await run({ status: "filed", handoff_id: handoff, delivery_id: delivery })).filed, true);
  assert.equal((await run({ status: "already_filed" })).filed, true);
  assert.equal((await run({ status: "filed", handoff_id: randomUUID(), delivery_id: delivery })).filed, false);
  assert.equal((await run({ status: "filed", handoff_id: handoff, delivery_id: randomUUID() })).filed, false);
  assert.equal((await run({ status: "pending" })).filed, false);
});

let snapshot: Snapshot;
async function fixture() {
  if (snapshot) return snapshot;
  const old = JSON.parse(await readFile(new URL("../../../generated-artifacts/acceptance/v1-record.json", import.meta.url), "utf8"));
  const text = "SYNTHETIC TEST TERMS\nA party may leave by email. No silent changes.\n";
  const fields = old.record.fields.map((f: { id: string; state: string; value: unknown }) => ({
    id: f.id, state: f.state, value: f.id === "terms.hash" ? digest(text)
      : f.value && typeof f.value === "object" && "identifier" in f.value ? (f.value as { identifier: string }).identifier : f.value,
    verification_class: "self_asserted",
  }));
  const now = new Date().toISOString();
  const record = await compileBindRecord({
    profile_id: DEFAULT_PROFILE_ID, profile_version: DEFAULT_PROFILE_VERSION,
    profile_checksum: await computeKernelProfileChecksum(DEFAULT_PROFILE_ID), field_definitions: [...CORE_FIELDS],
    fields, bound_at: now, prior_record_hash: null,
    onboarding: { ...old.record.attestations.onboarding, consented_at: now, terms_hash: digest(text) },
  });
  // Snapshot contains a fresh synthetic record, never a rewritten historical fixture.
  snapshot = { record, history: [], terms: { door: "generated", text } };
  return snapshot;
}
let assets: string;
async function assetDir() {
  if (assets) return assets;
  assets = await mkdtemp(`${tmpdir()}/handshake-fonts-`);
  await cp(new URL("../assets/", import.meta.url), assets, { recursive: true });
  await cp(new URL("../../handshake/public/schema-prime/core.v5.json", import.meta.url), `${assets}/core.v5.json`);
  return assets;
}
test("one hash: fresh records, receipts and identity carry the identity hash, never the build fingerprint", async () => {
  // Self-contained: compiles its own record (foundation-suite inputs)
  // rather than reading the generated acceptance fixture, so the
  // one-hash assertions run in any checkout.
  const text = "SYNTHETIC TEST TERMS\nA party may leave by email. No silent changes.\n";
  const fields = CORE_FIELDS.map((definition) => {
    const shared = { id: definition.id, state: "declared_value", verification_class: "self_asserted" };
    switch (definition.type) {
      case "text":
        return { ...shared, value: definition.id === "terms.reference_uri" ? "https://example.org/terms" : definition.id === "terms.version" ? "terms-1" : `Declared ${definition.id}` };
      case "contact":
        return { ...shared, value: "human@example.org" };
      case "enum":
        return { ...shared, value: definition.options?.[0] ?? "" };
      case "metric-with-as-of-date":
        return { ...shared, value: 5, as_of_date: "2026-10-04" };
      case "identifier-with-verification-class":
        return { ...shared, value: definition.id === "terms.hash" ? digest(text) : `reference-${definition.id}`,
          ...(definition.sensitive ? { verification_class: "verified", evidence_ref: "verifier:claim:2026-10-04" } : {}) };
      default:
        return { ...shared, value: `Declared ${definition.id}` };
    }
  });
  const now = new Date().toISOString();
  const record = await compileBindRecord({
    profile_id: DEFAULT_PROFILE_ID, profile_version: DEFAULT_PROFILE_VERSION,
    profile_checksum: await computeKernelProfileChecksum(DEFAULT_PROFILE_ID), field_definitions: [...CORE_FIELDS],
    fields, bound_at: now, prior_record_hash: null,
    onboarding: { consent: true, consented_at: now, screen_version: "00/1", evidence_ref: "onboarding:00:consent:test", terms_hash: digest(text), terms_retrievable_attested: true, terms_evidence_ref: "terms-retrieval:reference-1" },
  });
  const s: Snapshot = { record, history: [], terms: { door: "generated", text } };
  // (a) A freshly compiled bind record carries the one kernel hash of
  // record in its kernel_checksum field, under the successor version.
  assert.equal(s.record.kernel_checksum, KERNEL_IDENTITY_HASH);
  assert.equal(s.record.kernel_checksum, "7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5");
  assert.equal(s.record.kernel_version, "512-kernel/1.3.3");
  assert.notEqual(s.record.kernel_checksum, KERNEL_BUILD_FINGERPRINT);
  // (b) The derived 512-Receipt carries the one hash.
  const docs = await generateDocuments(s, await assetDir());
  assert.equal(docs.receipt.kernel_checksum, KERNEL_IDENTITY_HASH);
  assert.equal(docs.receipt.pinned_kernel_version, "512-kernel/1.3.3");
  // (c) The build fingerprint value appears in no receipt and no
  // identity payload.
  assert.ok(!Object.values(docs.receipt).includes(KERNEL_BUILD_FINGERPRINT));
  const identity = serviceIdentity();
  assert.equal(identity.kernel_pin, KERNEL_IDENTITY_HASH);
  assert.ok(!Object.values(identity).includes(KERNEL_BUILD_FINGERPRINT));
  assert.ok(!JSON.stringify(identity).includes(KERNEL_BUILD_FINGERPRINT));
});
test("generate both agreements, immutable App Storage byte identity and signed manifest", async () => {
  const s = await fixture(), docs = await generateDocuments(s, await assetDir());
  assert.equal(docs.pdf.subarray(0,5).toString(), "%PDF-");
  const json = JSON.parse(docs.json.toString());
  assert.deepEqual(json.x_512_handshake.receipt, docs.receipt);
  assert.deepEqual(json.x_512_handshake.kernel_record, JSON.parse(JSON.stringify(s.record)));
  assert.deepEqual(Object.keys(docs.receipt), ["declaration_hash","terms_hash","bound_at","worksheet_ref","kernel_checksum","pinned_kernel_version"]);
  assert.equal(docs.receipt.worksheet_ref, s.record.worksheet_checksum);
  const artifacts = [await storeArtifact("pdf", docs.pdf), await storeArtifact("json", docs.json)];
  for (const a of artifacts) {
    const fetched = await readArtifact(a);
    assert.equal(digest(fetched), a.sha256); assert.equal(fetched.length, a.bytes);
    assert.deepEqual(fetched, a.kind === "pdf" ? docs.pdf : docs.json);
    assert.deepEqual(await readArtifact(a), fetched);
    await assert.rejects(readArtifact({ ...a, sha256: "0".repeat(64) }), /integrity failed/);
  }
  const temp = await mkdtemp(`${tmpdir()}/handshake-pdf-text-`);
  await writeFile(`${temp}/agreement.pdf`, docs.pdf);
  const extracted = execFileSync("pdftotext", ["-layout", `${temp}/agreement.pdf`, "-"], { encoding: "utf8" });
  for (const [name,value] of Object.entries(docs.receipt)) {
    assert.ok(extracted.includes(name), `PDF contains ${name}`);
    assert.ok(extracted.replace(/\s+/g,"").includes(value.replace(/\s+/g,"")), `PDF contains ${name}'s full value`);
  }
  const raw = returnBody(delivery, handoff, docs.receipt, artifacts), body = JSON.parse(raw);
  assert.equal(body.protocol, "vex-handshake-return/1");
  assert.equal(body.manifest.pdf_sha256, artifacts[0].sha256);
  assert.equal(body.manifest.json_sha256, artifacts[1].sha256);
  assert.ok(!raw.includes("objectPath")); assert.ok(!raw.includes("https://"));
  const headers = signReturn(raw, delivery, keys.privateKey);
  assert.ok(verify(null, Buffer.from(raw), keys.publicKey, Buffer.from(headers["X-VEX-Signature"], "base64url")));
  const altered = Buffer.from(docs.pdf); altered[20] ^= 1;
  assert.notEqual(digest(altered), body.manifest.pdf_sha256);
  console.log(JSON.stringify({ evidence: "App Storage original/retrieved/retrieved-again SHA-256 and byte identity", artifacts: artifacts.map(({objectPath:_,...a})=>a) }));
});
test("Door 2 missing or altered terms blocks generation", async () => {
  const s = await fixture();
  const unavailable = async () => { throw new Error("Unavailable"); };
  await assert.rejects(generateDocuments({ ...s, terms: { door: "existing", text: "" } }, await assetDir(), unavailable), /BLOCKED.*Door 2/);
  await assert.rejects(generateDocuments({ ...s, terms: { door: "existing", text: "invented" } }, await assetDir(), async () => "altered"), /BLOCKED.*Door 2/);
  const fetched = await generateDocuments({ ...s, terms: { door: "existing", text: "" } }, await assetDir(), async () => s.terms.text);
  assert.deepEqual(fetched.receipt, JSON.parse(fetched.json.toString()).x_512_handshake.receipt);
});
test("tampered record cannot generate artifacts", async () => {
  const s = await fixture();
  await assert.rejects(generateDocuments({ ...s, record: { ...s.record, bound_at: new Date(0).toISOString() } }, await assetDir()), /validation/);
});

test("HTTP completion, launch replay, outbox, callback retrieval, reload and conflict sabotage", async (t) => {
  // This is a synthetic PRIME receiver, NOT the actual VEX guard or genuine operator run.
  // Private keys exist only in this test process and are never printed or persisted.
  process.env.VEX_PRIME_LAUNCH_PUBLIC_KEY = publicRaw;
  process.env.VEX_PRIME_RETURN_ORIGIN = origin;
  process.env.HANDSHAKE_RETURN_PRIVATE_KEY = keys.privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  // Only this isolated test worker substitutes an ephemeral registration.
  // No environment flag or HTTP request can unlock/change production registration.
  // Actual registered-key rejection is tested separately without this module mock.
  const registration = mock.module("../src/lib/platform-registration.ts", {
    namedExports: {
      adoptingPlatform, PlatformRegistrationConflict,
      registeredPrimeTrust: () => ({ key: publicRaw, origin }),
    },
  });
  const { default: app } = await import("../src/app");
  const { pumpDeliveries } = await import("../src/routes/handshake");
  const { pool } = await import("@workspace/db");
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address() as { port: number };
  const base = `http://127.0.0.1:${address.port}/api/handshake`;
  const nativeFetch = globalThis.fetch;
  const access = Buffer.alloc(32, 12).toString("base64url");
  const api = async (path: string, body?: object, token = access, requestOrigin = origin) => {
    const r = await nativeFetch(`${base}/${path}`, {
      method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${token}`, Origin: requestOrigin, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { code: r.status, body: await r.json() as any };
  };
  const readStatus = async (id = handoff, envelope = statusEnvelope(), requestOrigin = origin) => {
    // Intentionally no browser capability. Authentication is the signed header.
    const r = await nativeFetch(`${base}/handoffs/${id}/status`, {
      headers: { "X-VEX-Status-Envelope": envelope, Origin: requestOrigin },
    });
    return { code: r.status, body: await r.json() as any, cache: r.headers.get("Cache-Control") };
  };
  let deliveredRaw: string | undefined;
  const copied: Record<string, Buffer> = {};
  let fileCount = 0;
  // This public route requires neither a capability nor a PRIME signature/Origin.
  const identityResponse = await nativeFetch(`${base}/identity`, { headers: { Host: "attacker.example" } });
  assert.equal(identityResponse.status, 200);
  assert.equal(identityResponse.headers.get("Cache-Control"), "no-store");
  const identity = await identityResponse.json() as any;
  assert.equal(identity.public_key, publicRaw);
  assert.equal(identity.fingerprint, digest(Buffer.from(publicRaw, "base64url")).slice(0, 16));
  assert.equal(identity.key_state, "provisioned");
  assert.ok(!JSON.stringify(identity).includes("PRIVATE KEY"));
  // The stand-in validates raw signatures, mappings, manifest and fetched bytes.
  // It deliberately does not claim to execute the production PRIME guard.
  const receiver: typeof fetch = async (_url, init) => {
    const raw = String(init?.body), headers = new Headers(init?.headers);
    if (headers.get("X-VEX-Key-Id") !== "512-handshake-return-1"
      || !verify(null, Buffer.from(raw), keys.publicKey, Buffer.from(headers.get("X-VEX-Signature") ?? "", "base64url")))
      return Response.json({ error: "signature" }, { status: 401 });
    const body = JSON.parse(raw);
    if (body.handoff_id !== handoff || body.delivery_id !== headers.get("X-VEX-Delivery-Id"))
      return Response.json({ error: "handoff" }, { status: 409 });
    if (deliveredRaw) return raw === deliveredRaw ? Response.json({ status: "already_filed" }) : Response.json({}, { status: 409 });
    for (const a of body.artifacts) {
      const r = await nativeFetch(`${base}/handoffs/${handoff}/artifacts/${a.kind}`, { headers: {
        "X-VEX-Handoff-Id": handoff, "X-VEX-Delivery-Id": body.delivery_id,
      } });
      if (r.status !== 200) return Response.json({}, { status: 422 });
      const bytes = Buffer.from(await r.arrayBuffer());
      if (digest(bytes) !== a.sha256 || bytes.length !== a.bytes
        || body.manifest[`${a.kind}_sha256`] !== a.sha256 || body.manifest[`${a.kind}_bytes`] !== a.bytes)
        return Response.json({}, { status: 422 });
      copied[a.kind] = bytes;
    }
    assert.deepEqual(JSON.parse(copied.json.toString()).x_512_handshake.receipt, body.receipt);
    deliveredRaw = raw; fileCount++;
    return Response.json({ status: "filed", handoff_id: handoff, delivery_id: body.delivery_id });
  };
  globalThis.fetch = async (url, init) => String(url).startsWith(origin) ? receiver(url, init) : nativeFetch(url, init);
  const serverLaunchIds: string[] = [];
  try {
    const serverHandoff = randomUUID();
    serverLaunchIds.push(serverHandoff);
    const serverClaims = { ...claims, handoff_id: serverHandoff, jti: randomUUID(),
      return_destination: `${origin}/api/vex/worksheet/handoffs/${serverHandoff}/return`,
      answers: { accountable_party: "Synthetic carried operator", escalation_contact: "carried@example.org",
        "entity.human_contact": "other@example.org", "terms.version": "v1" } };
    const serverEnvelope = launch(serverClaims);
    let reference = "", completionToken = "";
    const launchPath = `handoffs/${serverHandoff}/launch`, pickupPath = `handoffs/${serverHandoff}/pickup`;
    await t.test("signed server launch stores answers and only the hash of its ten-minute pickup", async () => {
      const result = await api(launchPath, { launch_envelope: serverEnvelope });
      assert.equal(result.code, 202);
      reference = result.body.pickup_token;
      assert.match(reference, /^[A-Za-z0-9_-]{43}$/);
      assert.deepEqual(Object.keys(result.body), ["pickup_token"]);
      const stored = (await pool.query("SELECT * FROM handshake_deliveries WHERE handoff_id=$1", [serverHandoff])).rows[0];
      assert.deepEqual(stored.metadata.launch.answers, serverClaims.answers);
      assert.equal(stored.metadata.pickup.hash, digest(reference));
      assert.ok(stored.metadata.pickup.expires > Date.now() + 590000);
      assert.ok(!JSON.stringify(stored).includes(reference));
    });
    await t.test("single-use pickup retrieves answers and a distinct completion capability", async () => {
      assert.equal((await api(pickupPath, { pickup_token: Buffer.alloc(32, 99).toString("base64url") })).code, 401);
      assert.equal((await api(`handoffs/wrong/pickup`, { pickup_token: reference })).code, 401);
      const result = await api(pickupPath, { pickup_token: reference });
      assert.equal(result.code, 200);
      assert.deepEqual(result.body.answers, serverClaims.answers);
      assert.equal(result.body.handoff_id, serverHandoff);
      assert.equal(result.body.launch_envelope, undefined);
      completionToken = result.body.access_token;
      assert.notEqual(completionToken, reference);
      assert.equal((await api(pickupPath, { pickup_token: reference })).code, 401);
    });
    await t.test("server-launch replay cannot mint a second pickup", async () => {
      assert.equal((await api(launchPath, { launch_envelope: serverEnvelope })).code, 409);
    });
    await t.test("changed signed answers cannot overwrite an existing handoff", async () => {
      const changed = await api(launchPath, { launch_envelope: launch({
        ...serverClaims, answers: { accountable_party: "Changed" },
      }) });
      assert.equal(changed.code, 409);
      assert.deepEqual((await pool.query("SELECT metadata FROM handshake_deliveries WHERE handoff_id=$1", [serverHandoff])).rows[0].metadata.launch.answers, serverClaims.answers);
    });
    await t.test("tampered launch registers nothing and unknown reference reveals nothing", async () => {
      const tamperedId = randomUUID();
      serverLaunchIds.push(tamperedId);
      const bad = launch({ ...serverClaims, handoff_id: tamperedId,
        return_destination: `${origin}/api/vex/worksheet/handoffs/${tamperedId}/return`,
      }, attacker.privateKey);
      assert.equal((await api(`handoffs/${tamperedId}/launch`, { launch_envelope: bad })).code, 401);
      assert.equal((await pool.query("SELECT id FROM handshake_deliveries WHERE handoff_id=$1", [tamperedId])).rowCount, 0);
      const parts = serverEnvelope.split(".");
      parts[1] = Buffer.from(JSON.stringify({ ...serverClaims, answers: { accountable_party: "Tampered" } })).toString("base64url");
      assert.equal((await api(launchPath, { launch_envelope: parts.join(".") })).code, 401);
      assert.equal((await api(`handoffs/wrong/launch`, { launch_envelope: serverEnvelope })).code, 401);
    });
    await t.test("signed launch without answers retrieves an empty object", async () => {
      const id = randomUUID();
      serverLaunchIds.push(id);
      const result = await api(`handoffs/${id}/launch`, { launch_envelope: launch({
        ...claims, handoff_id: id, jti: randomUUID(), return_destination: `${origin}/api/vex/worksheet/handoffs/${id}/return`,
      }) });
      assert.equal(result.code, 202);
      assert.deepEqual((await api(`handoffs/${id}/pickup`, { pickup_token: result.body.pickup_token })).body.answers, {});
    });
    await t.test("reference-bound completion preserves hold-at-bind and blocks capability substitution", async () => {
      const s = await fixture();
      const refused = await api("completions", { access_token: access, handoff_id: serverHandoff, snapshot: s });
      assert.equal(refused.code, 401);
      const complete = await api("completions", { access_token: completionToken, handoff_id: serverHandoff, snapshot: s });
      assert.equal(complete.code, 200);
      assert.equal(complete.body.handoff_id, serverHandoff);
      assert.equal(complete.body.state, "awaiting_delivery_command");
      assert.equal(complete.body.artifacts.length, 3); // PDF, JSON and VKO generated together at bind
      const row = (await pool.query("SELECT metadata,next_attempt FROM handshake_deliveries WHERE handoff_id=$1", [serverHandoff])).rows[0];
      assert.equal(row.metadata.deliveryCommand, undefined);
      assert.equal(row.next_attempt, null);
    });
    await t.test("unknown ids and invalid values refuse the whole signed launch without a row", async () => {
      for (const answers of [
        { accountable_party: "Valid", unknown_id: "No home" },
        JSON.parse('{"__proto__":"No home"}'),
        { escalation_contact: "not an email" }, { access: "Everyone" },
        { "entity.legal_type": "Unknown entity" }, { accountable_party: "A".repeat(81) },
      ]) {
        const id = randomUUID(); serverLaunchIds.push(id);
        const result = await api(`handoffs/${id}/launch`, { launch_envelope: launch({
          ...claims, handoff_id: id, jti: randomUUID(), answers,
          return_destination: `${origin}/api/vex/worksheet/handoffs/${id}/return`,
        }) });
        assert.equal(result.code, 422);
        assert.match(result.body.error, /carried answer/);
        assert.equal((await pool.query("SELECT id FROM handshake_deliveries WHERE handoff_id=$1", [id])).rowCount, 0);
      }
    });
    await t.test("expired pickup refuses without exposing answers; concurrent pickup has one winner", async () => {
      for (const expired of [true, false]) {
        const id = randomUUID(); serverLaunchIds.push(id);
        const result = await api(`handoffs/${id}/launch`, { launch_envelope: launch({
          ...claims, handoff_id: id, jti: randomUUID(), answers: { accountable_party: "Private" },
          return_destination: `${origin}/api/vex/worksheet/handoffs/${id}/return`,
        }) });
        if (expired) await pool.query(`UPDATE handshake_deliveries SET metadata=jsonb_set(metadata,'{pickup,expires}','0') WHERE handoff_id=$1`, [id]);
        const responses = await Promise.all([1, 2].map(() => api(`handoffs/${id}/pickup`, { pickup_token: result.body.pickup_token })));
        assert.deepEqual(responses.map(r => r.code).sort(), expired ? [401, 401] : [200, 401]);
        for (const refused of responses.filter(r => r.code !== 200)) assert.equal(refused.body.answers, undefined);
      }
    });
    await t.test("handoff id alone and retired partial launch routes expose no answers", async () => {
      const noToken = await api(pickupPath, {});
      assert.equal(noToken.code, 400);
      assert.equal(noToken.body.answers, undefined);
      for (const path of ["launches", "launches/resolve"]) {
        const response = await nativeFetch(`${base}/${path}`, { method: "POST",
          headers: { "Content-Type": "application/json" }, body: "{}" });
        assert.equal(response.status, 404);
      }
    });
    assert.equal((await api("launch", { launch_envelope: launch(claims, attacker.privateKey), access_token: access })).code, 401);
    const registered = await api("launch", { launch_envelope: launch(), access_token: access });
    assert.equal(registered.code, 200);
    const id = registered.body.delivery_id;
    const beforeRead = (await pool.query("SELECT * FROM handshake_deliveries WHERE id=$1", [id])).rows[0];
    const reusableRead = statusEnvelope();
    const notBound = await readStatus(handoff, reusableRead);
    assert.equal(notBound.code, 200);
    assert.equal(notBound.cache, "no-store");
    assert.deepEqual(notBound.body, {
      handoff_id: handoff, state: "launched", bound: false, bound_at: null,
      artifacts: [], message: "Verified VEX launch; awaiting bind.",
    });
    assert.deepEqual((await readStatus(handoff, reusableRead)).body, notBound.body, "Read replay is safe until expiry.");
    assert.equal((await readStatus(handoff, statusEnvelope(commandData(), attacker.privateKey))).code, 401);
    const expiredRead = commandData();
    assert.equal((await readStatus(handoff, statusEnvelope({ ...expiredRead, iat: expiredRead.iat-121, exp: expiredRead.exp-121 }))).code, 401);
    assert.equal((await readStatus(handoff, statusEnvelope(commandData(), keys.privateKey,
      { alg: "EdDSA", typ: "VEX-HANDOFF-STATUS", kid: "unknown" }))).code, 401);
    assert.equal((await readStatus(handoff, statusEnvelope({ ...commandData(), handoff_id: randomUUID() }))).code, 401);
    assert.equal((await readStatus(handoff, reusableRead, "https://attacker.example")).code, 401);
    assert.equal((await readStatus(handoff, "")).code, 401);
    assert.equal((await readStatus(handoff, command())).code, 401, "Command cannot be used as read token.");
    const unknownHandoff = randomUUID();
    assert.equal((await readStatus(unknownHandoff, statusEnvelope({ ...commandData(), handoff_id: unknownHandoff }))).code, 404);
    assert.equal((await api(`handoffs/${handoff}/delivery-command`, { command_envelope: statusEnvelope() })).code, 401,
      "Read token cannot authorize delivery.");
    const unboundCommand = await api(`handoffs/${handoff}/delivery-command`, { command_envelope: command() });
    assert.equal(unboundCommand.code, 409);
    assert.equal(unboundCommand.body.error, "Handoff is not bound yet.");
    assert.deepEqual((await pool.query("SELECT * FROM handshake_deliveries WHERE id=$1", [id])).rows[0], beforeRead,
      "Valid, repeated and declined reads and unbound command must not mutate the handoff.");
    assert.equal((await api("launch", { launch_envelope: launch(), access_token: Buffer.alloc(32,13).toString("base64url") })).code, 409);
    assert.equal((await api("launch", { launch_envelope: launch(), access_token: access })).body.delivery_id, id);
    const s = await fixture();
    const input = { launch_envelope: launch(), access_token: access, snapshot: s };
    const completion = await api("completions", input);
    assert.equal(completion.code, 200);
    assert.equal(completion.body.state, "awaiting_delivery_command", completion.body.message);
    assert.equal(completion.body.artifacts.length, 3); // PDF, JSON and VKO generated together at bind
    const heldBeforeRead = (await pool.query("SELECT * FROM handshake_deliveries WHERE id=$1", [id])).rows[0];
    const boundRead = await readStatus();
    assert.equal(boundRead.code, 200);
    assert.equal(boundRead.body.state, "awaiting_delivery_command");
    assert.equal(boundRead.body.bound, true);
    assert.equal(boundRead.body.bound_at, s.record.bound_at);
    assert.deepEqual(boundRead.body.artifacts, completion.body.artifacts);
    assert.ok(boundRead.body.artifacts.every((a: object) => !("objectPath" in a)));
    assert.deepEqual((await pool.query("SELECT * FROM handshake_deliveries WHERE id=$1", [id])).rows[0], heldBeforeRead,
      "Bound status read must not release hold or alter metadata, leases, payload or artifacts.");
    await pumpDeliveries();
    assert.equal(fileCount, 0, "Bind must not send before command.");
    assert.equal((await api(`deliveries/${id}/retry`, {})).code, 409, "Browser cannot bypass command.");
    const held = (await pool.query("SELECT metadata FROM handshake_deliveries WHERE id=$1", [id])).rows[0].metadata;
    assert.equal(typeof held.body, "string");
    // Legacy pending rows without an accepted command are also barred by the worker.
    await pool.query("UPDATE handshake_deliveries SET state='pending',next_attempt=now() WHERE id=$1", [id]);
    await pumpDeliveries();
    assert.equal(fileCount, 0);
    assert.equal((await api(`deliveries/${id}`)).body.state, "awaiting_delivery_command");
    const commandPath = `handoffs/${handoff}/delivery-command`;
    const goodCommand = command();
    assert.equal((await api(commandPath, { command_envelope: command(commandData(), attacker.privateKey) })).code, 401);
    assert.equal((await api(commandPath, { command_envelope: command({ ...commandData(), handoff_id: randomUUID() }) })).code, 401);
    assert.equal((await api(commandPath, { command_envelope: goodCommand }, access, "https://attacker.example")).code, 401);
    const expired = commandData();
    assert.equal((await api(commandPath, { command_envelope: command({ ...expired, iat: expired.iat-121, exp: expired.exp-121 }) })).code, 401);
    assert.equal((await api(commandPath, { command_envelope: "malformed" })).code, 401);
    assert.equal(fileCount, 0, "Declined commands must never release the hold.");
    // PRIME's command needs no browser bearer capability. Concurrent exact replay is refused.
    const commands = await Promise.all([
      api(commandPath, { command_envelope: goodCommand }, "no-browser-capability"),
      api(commandPath, { command_envelope: goodCommand }, "no-browser-capability"),
    ]);
    assert.deepEqual(commands.map(c => c.code).sort(), [202,409]);
    const accepted = commands.find(c => c.code === 202)!;
    assert.equal(accepted.body.state, "pending");
    const commanded = (await pool.query("SELECT metadata FROM handshake_deliveries WHERE id=$1", [id])).rows[0].metadata;
    assert.equal(commanded.body, held.body, "Command must not reserialize the stored return.");
    assert.deepEqual(commanded.artifacts, held.artifacts, "Command must not regenerate artifacts.");
    await pumpDeliveries();
    for (let n=0; n<40 && (await api(`deliveries/${id}`)).body.state !== "filed"; n++)
      await new Promise(resolve => setTimeout(resolve, 50));
    const reloaded = await api(`deliveries/${id}`);
    assert.equal(reloaded.body.state, "filed");
    const filedRead = await readStatus();
    assert.equal(filedRead.body.state, "filed");
    assert.equal(filedRead.body.bound, true);
    assert.equal(filedRead.body.bound_at, s.record.bound_at);
    assert.equal(fileCount, 1);
    assert.equal((await api(commandPath, { command_envelope: goodCommand })).code, 409, "Exact replay after filing refused.");
    assert.equal((await api(commandPath, { command_envelope: command() })).code, 409, "Fresh command after filing refused.");
    assert.equal((await api(`deliveries/${id}`, undefined, "wrong")).code, 401);
    const onceMore = await api("completions", input);
    assert.equal(onceMore.body.state, "filed");
    assert.deepEqual(onceMore.body.artifacts, completion.body.artifacts);
    const persisted = (await pool.query("SELECT metadata FROM handshake_deliveries WHERE id=$1", [id])).rows[0].metadata;
    assert.equal(persisted.body, deliveredRaw);
    const repeated = await deliver(persisted.body, claims.return_destination, id, handoff, { key: keys.privateKey, fetcher: receiver });
    assert.equal(repeated.filed, true); assert.equal(fileCount, 1);
    const forged = await receiver(claims.return_destination, {
      body: persisted.body, headers: signReturn(persisted.body, id, attacker.privateKey),
    });
    assert.equal(forged.status, 401);
    const wrongHandoffRaw = JSON.stringify({ ...JSON.parse(persisted.body), handoff_id: randomUUID() });
    assert.equal((await receiver(claims.return_destination, {
      body: wrongHandoffRaw, headers: signReturn(wrongHandoffRaw, id, keys.privateKey),
    })).status, 409);
    const wrong = await nativeFetch(`${base}/handoffs/${randomUUID()}/artifacts/pdf`, { headers: {
      "X-VEX-Handoff-Id": handoff, "X-VEX-Delivery-Id": id,
    } });
    assert.equal(wrong.status, 401);
    const changed = structuredClone(s);
    // A different genuine compiled record must not replace the handoff's result.
    const another = await compileBindRecord({
      profile_id: DEFAULT_PROFILE_ID, profile_version: DEFAULT_PROFILE_VERSION,
      profile_checksum: await computeKernelProfileChecksum(DEFAULT_PROFILE_ID),
      field_definitions: [...CORE_FIELDS], fields: s.record.fields.map(f => ({
        ...f, value: f.value && typeof f.value === "object" && "identifier" in f.value ? f.value.identifier : f.value,
        verification_class: "self_asserted",
      })), bound_at: new Date().toISOString(), prior_record_hash: null,
      onboarding: s.record.attestations.onboarding,
    });
    changed.record = another;
    assert.equal((await api("completions", { ...input, snapshot: changed })).code, 409);
    const standalone = await api("completions", { access_token: access, snapshot: changed });
    assert.equal(standalone.code, 200);
    assert.equal(standalone.body.state, "local");
    assert.equal(standalone.body.artifacts.length, 3); // PDF, JSON and VKO generated together at bind
    const localMetadata = (await pool.query("SELECT metadata FROM handshake_deliveries WHERE id=$1",
      [standalone.body.delivery_id])).rows[0].metadata;
    assert.equal(localMetadata.body, undefined, "Standalone has no return to command.");
    for (const a of completion.body.artifacts) {
      const r = await nativeFetch(`${base}/deliveries/${id}/artifacts/${a.kind}`, { headers: { Authorization: `Bearer ${access}` } });
      assert.equal(r.status, 200);
      const bytes = Buffer.from(await r.arrayBuffer());
      assert.deepEqual(bytes, copied[a.kind]); assert.equal(digest(bytes), a.sha256);
    }
    const oldMetadata = { ...persisted, boundAt: new Date(Date.now()-86400001).toISOString() };
    await pool.query("UPDATE handshake_deliveries SET metadata=$2 WHERE id=$1", [id, oldMetadata]);
    const expiredRetrieval = await nativeFetch(`${base}/handoffs/${handoff}/artifacts/pdf`, {
      headers: { "X-VEX-Handoff-Id": handoff, "X-VEX-Delivery-Id": id },
    });
    assert.equal(expiredRetrieval.status, 410);
    assert.equal((await api(`deliveries/${id}/retry`, {})).code, 410);
    const expiredWindowRead = await readStatus();
    assert.equal(expiredWindowRead.code, 200, "Status is readable after delivery window; reads never expire the row.");
    assert.equal(expiredWindowRead.body.bound, true);
    await pool.query("UPDATE handshake_deliveries SET metadata=$2 WHERE id=$1", [id, persisted]);
    const alteredArtifacts = structuredClone(JSON.parse(persisted.body));
    alteredArtifacts.artifacts[0].sha256 = "0".repeat(64);
    const alteredRaw = JSON.stringify(alteredArtifacts);
    assert.equal((await receiver(claims.return_destination, {
      body: alteredRaw, headers: signReturn(alteredRaw, id, keys.privateKey),
    })).status, 409);
    console.log(JSON.stringify({ evidence: "synthetic callback + real Express/PostgreSQL/App Storage",
      handoff_id: handoff, delivery_id: id, state: reloaded.body.state, copies: completion.body.artifacts,
      sabotage: ["forged launch 401", "forged return 401", "launch replay 409", "callback substitution rejected",
        "wrong handoff 401/409", "altered artifacts 409", "different valid result 409",
        "forged command 401", "wrong-handoff command 401", "expired command 401", "wrong-origin command 401",
        "concurrent command replay 409", "command after filing 409", "browser bypass 409"],
      holdAtBind: "no return before command, including legacy pending rows",
      commandGate: "202 then filed; stored return bytes and artifacts unchanged",
      handoffStatus: {
        transport: "X-VEX-Status-Envelope header; typ VEX-HANDOFF-STATUS",
        authorised: 200, forged: 401, expired: 401, wrongKey: 401, wrongHandoff: 401, unknown: 404,
        unbound: "launched; bound=false; bound_at=null; command 409 not bound",
        bound: "awaiting_delivery_command; bound=true; exact bound_at and artifacts",
        filed: "filed; bound=true", sideEffects: "full row unchanged before/after reads",
      },
      exactRepeat: "already_filed; fileCount=1", genuineVexGuard: "NOT RUN" }));
  } finally {
    if (serverLaunchIds.length) await pool.query("DELETE FROM handshake_deliveries WHERE handoff_id=ANY($1::text[])", [serverLaunchIds]);
    registration.restore();
    globalThis.fetch = nativeFetch;
    await new Promise<void>(resolve => server.close(() => resolve()));
    await pool.end();
    delete process.env.HANDSHAKE_RETURN_PRIVATE_KEY;
    delete process.env.VEX_PRIME_LAUNCH_PUBLIC_KEY;
    delete process.env.VEX_PRIME_RETURN_ORIGIN;
  }
});

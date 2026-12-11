import { test, mock } from "node:test";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import http from "node:http";
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { CRC32C } from "@google-cloud/storage";
import * as kernel from "@workspace/kernel-512";

// Every refusal the launch route can give, hit over HTTP: { code, error } with a stable code
// and one plain sentence. Storage runs through the real agreement-storage module against a
// local GCS JSON-API double; PRIME registration and two kernel calls are switchable doubles.
const flags = { gcsFail: "" as "" | "terms" | "agreements", trust: "ok" as string, integrity: true, compile: true };

const objects = new Map<string, Buffer>();
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const hashes = (d: Buffer) => { const c = new CRC32C(); c.update(d);
  return { md5Hash: createHash("md5").update(d).digest("base64"), crc32c: c.toString() }; };
const gcs = http.createServer(async (req, res) => {
  const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
  const url = new URL(req.url!.replace(/^\/storage\/v1(?=\/b\/)/, ""), "http://x"), body = Buffer.concat(chunks);
  const up = /^(?:\/upload\/storage\/v1)?\/b\/([^/]+)\/o$/.exec(url.pathname);
  const obj = /^\/b\/([^/]+)\/o\/(.+)$/.exec(url.pathname);
  if (up && req.method === "POST") {
    const name = url.searchParams.get("name")!;
    if (flags.gcsFail && name.includes(`/${flags.gcsFail}/`)) { res.writeHead(500).end('{"error":{"code":500}}'); return; }
    const boundary = /boundary=([^;]+)/.exec(String(req.headers["content-type"]))![1];
    const part = body.toString("latin1").split(`--${boundary}`).filter(p => p.includes("\r\n\r\n"))[1];
    const data = Buffer.from(part.split("\r\n\r\n").slice(1).join("\r\n\r\n").replace(/\r\n$/, ""), "latin1");
    objects.set(`${up[1]}/${name}`, data);
    res.writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ bucket: up[1], name, generation: "1", size: String(data.length), ...hashes(data) }));
    return;
  }
  const data = obj && objects.get(`${obj[1]}/${decodeURIComponent(obj[2])}`);
  if (obj && req.method === "DELETE") { res.writeHead(204).end(); return; }
  if (data) { const h = hashes(data); res.writeHead(200, { "x-goog-hash": `crc32c=${h.crc32c},md5=${h.md5Hash}` }).end(data); return; }
  res.writeHead(404, { "content-type": "application/json" }).end('{"error":{"code":404}}');
});

const prime = generateKeyPairSync("ed25519"), service = generateKeyPairSync("ed25519");
const origin = "https://prime-refusals.example.org", ownOrigin = "https://handshake-refusals.example.org";
const key = prime.publicKey.export({ format: "jwk" }).x!;
const answers = (): Record<string, unknown> => ({
  ...Object.fromEntries(kernel.CORE_FIELDS.filter(f => f.tier === "DEEP" && f.id !== "entity.human_contact").map(f => [f.id, { declined: true }])),
  artifact_name: "Refusal channel", accountable_party: "Refusal publisher", authority_basis: "Owned",
  identity_verification: "self_asserted", access: "Open to all",
  exit_notice: "Email the human; effective on receipt; past receipts stay valid.", counterparty_exit_path: "Email the human to cancel.",
  "terms.counterparty_class": "Individual", "terms.equality": "Identical for all parties",
  "change.notice_method": "Email to all parties", escalation_contact: "operator@example.org",
});
function claims(a = answers()) {
  const handoff_id = randomUUID(), iat = Math.floor(Date.now() / 1000);
  return { handoff_id, return_destination: `${origin}/api/vex/worksheet/handoffs/${handoff_id}/return`,
    aud: "512-handshake", iat, exp: iat + 1800, jti: randomUUID(), declaration_complete: true, answers: a,
    consent: { consent_given: true, consent_text: "I consent.", consented_at: new Date().toISOString(),
      consented_by: "Refusal publisher", onboarding_non_coercive: true } } as Record<string, any>;
}
const jws = (c: object) => {
  const h = Buffer.from(JSON.stringify({ alg: "EdDSA", typ: "VEX-LAUNCH", kid: "vex-prime-launch-1" })).toString("base64url");
  const p = Buffer.from(JSON.stringify(c)).toString("base64url");
  return `${h}.${p}.${sign(null, Buffer.from(`${h}.${p}`), prime.privateKey).toString("base64url")}`;
};

test("launch-route refusal table: every refusal is a stable code and one plain sentence", async t => {
  await new Promise<void>(r => gcs.listen(0, "127.0.0.1", () => r()));
  const saved = { ...process.env };
  process.env.STORAGE_EMULATOR_HOST = `http://127.0.0.1:${(gcs.address() as { port: number }).port}`;
  process.env.PRIVATE_OBJECT_DIR = "/refusal-bucket/.private";
  process.env.HANDSHAKE_PUBLIC_BASE_URL = ownOrigin;
  process.env.HANDSHAKE_RETURN_PRIVATE_KEY = service.privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  const real = await import("../src/lib/platform-registration.ts");
  const registration = mock.module("../src/lib/platform-registration.ts", { namedExports: {
    adoptingPlatform: real.adoptingPlatform, PlatformRegistrationConflict: real.PlatformRegistrationConflict,
    registeredPrimeTrust: () => {
      if (flags.trust === "conflict") throw new real.PlatformRegistrationConflict("VEX_PRIME_RETURN_ORIGIN mismatch: configured \"https://other.example.org\", registered \"https://vex-prime.replit.app\".");
      if (flags.trust === "empty") return { origin: "", key: "" };
      if (flags.trust === "badkey") return { origin, key: "not-a-key" };
      if (flags.trust === "parked") return undefined;
      return { origin, key };
    } } });
  const kernelMock = mock.module("@workspace/kernel-512", { namedExports: { ...kernel,
    verifyKernelIntegrity: async (...a: Parameters<typeof kernel.verifyKernelIntegrity>) =>
      flags.integrity ? kernel.verifyKernelIntegrity(...a) : { ok: false, failed_self_check: "kernel_checksum", computed: "0" },
    compileBindRecord: async (...a: Parameters<typeof kernel.compileBindRecord>) => {
      if (!flags.compile) throw new Error("synthetic kernel refusal"); return kernel.compileBindRecord(...a); },
  } });
  const { default: app } = await import("../src/app");
  const { pool } = await import("@workspace/db");
  const server = app.listen(0, "127.0.0.1"); await new Promise(r => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const nativeFetch = globalThis.fetch, handoffs: string[] = [];
  let primeIdentity: () => Promise<Response> = async () => { throw new Error("down"); };
  globalThis.fetch = async (url, init) => {
    const a = String(url);
    if (a.startsWith(ownOrigin)) return nativeFetch(a.replace(ownOrigin, base), init);
    if (a.endsWith("/api/platform/identity")) return primeIdentity();
    throw new Error(`unexpected outbound ${a}`);
  };
  const raw = async (path: string, body: string, contentType = "application/json") => {
    const r = await nativeFetch(`${base}/api/handshake/handoffs/${path}/launch`, { method: "POST",
      headers: { "Content-Type": contentType, Origin: origin }, body });
    return { status: r.status, body: await r.json() as { code: string; error: string } };
  };
  const launch = async (c = claims(), pathId = c.handoff_id) => { handoffs.push(c.handoff_id);
    return raw(pathId, JSON.stringify({ launch_envelope: jws(c) })); };
  const reset = () => Object.assign(flags, { gcsFail: "", trust: "ok", integrity: true, compile: true });
  const table: Array<[number, string, string]> = [];
  const expect = async (name: string, status: number, code: string, run: () => Promise<{ status: number; body: { code: string; error: string } }>) => {
    await t.test(`${code} — ${name}`, async () => {
      reset();
      try {
        const r = await run();
        assert.equal(r.status, status, JSON.stringify(r.body)); assert.equal(r.body.code, code);
        assert.equal(typeof r.body.error, "string"); assert.ok(r.body.error.length > 10 && !r.body.error.includes("\n"));
        table.push([status, code, r.body.error]);
      } finally { reset(); delete process.env.VEX_PRIME_URL; }
    });
  };
  try {
    await t.test("control: a valid headless launch succeeds end to end (202, three documents held)", async () => {
      const c = claims(), r = await launch(c);
      assert.equal(r.status, 202, JSON.stringify(r.body));
      const row = (await pool.query("SELECT state, metadata FROM handshake_deliveries WHERE handoff_id=$1", [c.handoff_id])).rows[0];
      assert.equal(row.state, "awaiting_delivery_command");
      assert.deepEqual(row.metadata.artifacts.map((x: { kind: string }) => x.kind), ["pdf", "json", "vko"]);
      assert.match(row.metadata.generatedTerms.objectPath, /^\/refusal-bucket\/\.private\/terms\//);
    });
    const stored = async (row: any, kind: string) => objects.get(row.metadata.artifacts.find((a: any) => a.kind === kind).objectPath.slice(1))!;
    const pdfText = (bytes: Buffer) => { const f = `${tmpdir()}/od-${randomUUID()}.pdf`; writeFileSync(f, bytes);
      return execFileSync("pdftotext", ["-layout", f, "-"], { encoding: "utf8" }); };
    await t.test("OFFICIAL DETAILS — a full block is filed with the declaration, carried in the JSON and printed on an appended PDF page", async () => {
      const official = { legal_entity_name: "Refusal Publishing Ltd.", jurisdiction: "Canada · Ontario",
        registration_number: "ON-1000123456", tax_number: "123456789RC0001", business_licence_number: "BL-77-2026",
        serial_titles: [{ title: "The Refusal Review", issn: "2817-123X" }, { title: "Refusal Quarterly", issn: "1234-5679" }] };
      const c = { ...claims(), official_details: official }, r = await launch(c);
      assert.equal(r.status, 202, JSON.stringify(r.body));
      const row = (await pool.query("SELECT state, record_hash, metadata FROM handshake_deliveries WHERE handoff_id=$1", [c.handoff_id])).rows[0];
      assert.equal(row.state, "awaiting_delivery_command");
      // Held: filed with the declaration (snapshot), beside the record, never inside it.
      assert.deepEqual(row.metadata.snapshot.official_details, official);
      assert.equal(JSON.stringify(row.metadata.snapshot.record).includes("Refusal Publishing Ltd."), false);
      // The receipt keeps its six values; the signed manifest seals the documents that carry the block.
      const body = JSON.parse(row.metadata.body);
      assert.deepEqual(Object.keys(body.receipt).sort(), ["bound_at", "declaration_hash", "kernel_checksum", "pinned_kernel_version", "terms_hash", "worksheet_ref"]);
      const json = JSON.parse((await stored(row, "json")).toString("utf8"));
      assert.deepEqual(json.x_512_handshake.official_details, official);
      assert.equal(sha(await stored(row, "json")), body.manifest.json_sha256);
      assert.equal(sha(await stored(row, "pdf")), body.manifest.pdf_sha256);
      const text = pdfText(await stored(row, "pdf"));
      const appended = text.slice(text.lastIndexOf("OFFICIAL DETAILS — AS BOUND"));
      for (const line of ["Legal name: Refusal Publishing Ltd.", "Registered in: Canada · Ontario",
        "Company or incorporation number: ON-1000123456", "Tax number: 123456789RC0001", "Business licence number: BL-77-2026",
        "Serial title, with its ISSN: The Refusal Review — ISSN 2817-123X", "Serial title, with its ISSN: Refusal Quarterly — ISSN 1234-5679"])
        assert.ok(appended.includes(line), line);
      assert.ok(text.indexOf("RETURN RECEIPT") < text.lastIndexOf("OFFICIAL DETAILS — AS BOUND"), "appended after the canon pages");
      assert.match(text, /Template 0\.6 · Kernel/);
    });
    await t.test("OFFICIAL DETAILS — a partly stated block prints 'Not stated.' for each unstated field", async () => {
      const c = { ...claims(), official_details: { legal_entity_name: "Sparse Publisher", jurisdiction: null, registration_number: null,
        tax_number: null, business_licence_number: null, serial_titles: [] } }, r = await launch(c);
      assert.equal(r.status, 202, JSON.stringify(r.body));
      const row = (await pool.query("SELECT metadata FROM handshake_deliveries WHERE handoff_id=$1", [c.handoff_id])).rows[0];
      assert.deepEqual(row.metadata.snapshot.official_details, { legal_entity_name: "Sparse Publisher", jurisdiction: null,
        registration_number: null, tax_number: null, business_licence_number: null, serial_titles: [] });
      const text = pdfText(await stored(row, "pdf"));
      for (const line of ["Legal name: Sparse Publisher", "Registered in: Not stated.", "Company or incorporation number: Not stated.",
        "Tax number: Not stated.", "Business licence number: Not stated.", "Serial title, with its ISSN: Not stated."]) assert.ok(text.includes(line), line);
    });
    await t.test("CAPACITY — a declaration bound with 'on behalf of' carries it in the record, JSON and PDF; read back", async () => {
      const c = { ...claims(), capacities: ["publish_on_behalf_of_named_principals"] }, r = await launch(c);
      assert.equal(r.status, 202, JSON.stringify(r.body));
      const row = (await pool.query("SELECT state, metadata FROM handshake_deliveries WHERE handoff_id=$1", [c.handoff_id])).rows[0];
      assert.equal(row.state, "awaiting_delivery_command");
      const statement = "The participant may publish on behalf of named principals, and answers for those declarations as its own.";
      assert.deepEqual(row.metadata.snapshot.capacities, [{ id: "publish_on_behalf_of_named_principals", statement }]);
      const body = JSON.parse(row.metadata.body);
      const jsonBytes = await stored(row, "json"), json = JSON.parse(jsonBytes.toString("utf8"));
      assert.deepEqual(json.x_512_handshake.capacities, [{ id: "publish_on_behalf_of_named_principals", statement }]);
      assert.equal(sha(jsonBytes), body.manifest.json_sha256); // the signed return seals the JSON that carries it
      const text = pdfText(await stored(row, "pdf")).replace(/\s+/g, " ");
      assert.ok(text.includes("STANDING CAPACITY — AS BOUND") && text.includes(statement));
      console.info("CAPACITY_READ_BACK " + JSON.stringify({ handoff_id: c.handoff_id, declaration_hash: row.metadata.snapshot.record.record_hash,
        snapshot_capacities: row.metadata.snapshot.capacities, json_capacities: json.x_512_handshake.capacities,
        pdf_line: text.slice(text.indexOf("STANDING CAPACITY"), text.indexOf("Bound with the declaration")).trim() }));
    });
    await t.test("OFFICIAL DETAILS — no block: documents in today's shape (no official_details key, no appended page)", async () => {
      const c = claims(), r = await launch(c);
      assert.equal(r.status, 202, JSON.stringify(r.body));
      const row = (await pool.query("SELECT metadata FROM handshake_deliveries WHERE handoff_id=$1", [c.handoff_id])).rows[0];
      assert.equal("official_details" in row.metadata.snapshot, false);
      const json = JSON.parse((await stored(row, "json")).toString("utf8"));
      assert.deepEqual(Object.keys(json.x_512_handshake), ["receipt", "kernel_record", "terms_text", "witnessing"]); // no capacities either
      assert.equal("capacities" in row.metadata.snapshot, false);
      const text = pdfText(await stored(row, "pdf"));
      assert.doesNotMatch(text, /OFFICIAL DETAILS|Legal name:|Company or incorporation number:|Serial title/);
    });
    // 400 / 413 — request shape
    await expect("body is not the launch schema", 400, "HANDSHAKE_REQUEST_MALFORMED", () => raw(randomUUID(), "{}"));
    await expect("body is not JSON", 400, "HANDSHAKE_REQUEST_MALFORMED", () => raw(randomUUID(), "{not json"));
    await expect("handoff id has illegal characters", 400, "HANDSHAKE_REQUEST_MALFORMED", () => launch(claims(), "bad%20id"));
    await expect("body over the 2 MB limit", 413, "HANDSHAKE_REQUEST_TOO_LARGE",
      () => raw(randomUUID(), JSON.stringify({ launch_envelope: "x".repeat(2_200_000) })));
    // 401 / 409 — envelope
    await expect("garbage envelope", 401, "HANDSHAKE_LAUNCH_INVALID", () => raw(randomUUID(), JSON.stringify({ launch_envelope: "a.b.c" })));
    await expect("signed handoff differs from the path", 401, "HANDSHAKE_LAUNCH_PATH_MISMATCH", () => launch(claims(), randomUUID()));
    await expect("launch replay", 409, "HANDSHAKE_LAUNCH_REPLAY", async () => {
      const c = claims(); c.declaration_complete = false; delete c.consent; c.answers = { artifact_name: "x" };
      assert.equal((await launch(c)).status, 202); return launch(c); });
    // 422 — declaration
    await expect("unknown carried answer", 422, "HANDSHAKE_ANSWER_INVALID", () => launch(claims({ ...answers(), unknown_id: "x" })));
    await expect("consent missing", 422, "HANDSHAKE_CONSENT_INVALID", () => { const c = claims(); delete c.consent; return launch(c); });
    await expect("CORE answer missing", 422, "HANDSHAKE_DECLARATION_INCOMPLETE", () => {
      const a = answers(); delete a.escalation_contact; return launch(claims(a)); });
    await expect("Door 2 terms unreachable", 422, "HANDSHAKE_TERMS_UNAVAILABLE",
      () => launch(claims({ ...answers(), "terms.reference_uri": "https://127.0.0.1/terms", "terms.version": "v1" })));
    await expect("kernel refuses the bind", 422, "HANDSHAKE_KERNEL_REFUSED", () => { flags.compile = false; return launch(); });
    await expect("headless bind declaring a sensitive identifier the kernel did not retain (template 0.5)", 422,
      "AGREEMENT_IDENTIFIER_VALUE_NOT_RETAINED", () => launch(claims({ ...answers(),
        "entity.registration_number": { identifier: "PRIVATE-REFUSAL-ID", verification: "verified", evidence_ref: "publisher:registry-check" } })));
    await expect("official_details ISSN in the wrong shape (nothing filed)", 422, "HANDSHAKE_OFFICIAL_DETAILS_INVALID", async () => {
      const c = { ...claims(), official_details: { legal_entity_name: "X", serial_titles: [{ title: "T", issn: "12345678" }] } };
      const res = await launch(c);
      assert.match(res.body.error, /^Official details refused: serial_titles item 1 ISSN "12345678" is not in the shape ####-####, with the last character a digit or X\. Nothing was filed\.$/);
      assert.equal((await pool.query("SELECT 1 FROM handshake_deliveries WHERE handoff_id=$1", [c.handoff_id])).rowCount, 0);
      return res; });
    await expect("official_details serial_titles not a list (nothing filed)", 422, "HANDSHAKE_OFFICIAL_DETAILS_INVALID", async () => {
      const c = { ...claims(), official_details: { serial_titles: { title: "T", issn: "1234-5679" } } };
      const res = await launch(c);
      assert.match(res.body.error, /serial_titles must be a list of title and ISSN pairs\. Nothing was filed\.$/);
      assert.equal((await pool.query("SELECT 1 FROM handshake_deliveries WHERE handoff_id=$1", [c.handoff_id])).rowCount, 0);
      return res; });
    await expect("official_details on a browser-pickup launch (nothing filed)", 422, "HANDSHAKE_OFFICIAL_DETAILS_INVALID", async () => {
      const c = claims(); c.declaration_complete = false; delete c.consent; c.answers = { artifact_name: "x" };
      const res = await launch({ ...c, official_details: { legal_entity_name: "X" } });
      assert.equal((await pool.query("SELECT 1 FROM handshake_deliveries WHERE handoff_id=$1", [c.handoff_id])).rowCount, 0);
      return res; });
    await expect("capacities naming something that is not a standing capacity (nothing filed)", 422, "HANDSHAKE_CAPACITIES_INVALID", async () => {
      const c = { ...claims(), capacities: ["sponsor:Acme"] }, res = await launch(c);
      assert.equal((await pool.query("SELECT 1 FROM handshake_deliveries WHERE handoff_id=$1", [c.handoff_id])).rowCount, 0);
      return res; });
    await expect("capacities on a browser-pickup launch (nothing filed)", 422, "HANDSHAKE_CAPACITIES_INVALID", async () => {
      const c = claims(); c.declaration_complete = false; delete c.consent; c.answers = { artifact_name: "x" };
      const res = await launch({ ...c, capacities: ["publish_on_behalf_of_named_principals"] });
      assert.equal((await pool.query("SELECT 1 FROM handshake_deliveries WHERE handoff_id=$1", [c.handoff_id])).rowCount, 0);
      return res; });
    await expect("documents could not be stored after bind", 422, "HANDSHAKE_DOCUMENTS_FAILED", () => { flags.gcsFail = "agreements"; return launch(); });
    // 500 — unexpected
    await expect("storage service error before bind", 500, "HANDSHAKE_OPERATION_FAILED", () => { flags.gcsFail = "terms"; return launch(); });
    // 503 — service configuration
    await expect("kernel copy fails integrity", 503, "HANDSHAKE_KERNEL_INTEGRITY", () => { flags.integrity = false; return launch(); });
    for (const [label, value] of [["absent", undefined], ["not HTTPS", "http://handshake-refusals.example.org"]] as const)
      await expect(`HANDSHAKE_PUBLIC_BASE_URL ${label}`, 503, "HANDSHAKE_PUBLIC_BASE_URL_NOT_CONFIGURED", async () => {
        if (value === undefined) delete process.env.HANDSHAKE_PUBLIC_BASE_URL; else process.env.HANDSHAKE_PUBLIC_BASE_URL = value;
        try { return await launch(); } finally { process.env.HANDSHAKE_PUBLIC_BASE_URL = ownOrigin; } });
    for (const [label, value] of [["absent", undefined], ["no leading slash", "refusal-bucket/.private"], ["bucket only as relative", "bucket"]] as const)
      await expect(`PRIVATE_OBJECT_DIR ${label}`, 503, "HANDSHAKE_PRIVATE_STORAGE_NOT_CONFIGURED", async () => {
        if (value === undefined) delete process.env.PRIVATE_OBJECT_DIR; else process.env.PRIVATE_OBJECT_DIR = value;
        try { return await launch(); } finally { process.env.PRIVATE_OBJECT_DIR = "/refusal-bucket/.private"; } });
    await expect("PRIME registration conflicts with configuration", 503, "HANDSHAKE_PRIME_REGISTRATION_MISMATCH", () => { flags.trust = "conflict"; return launch(); });
    await expect("PRIME launch trust empty", 503, "HANDSHAKE_PRIME_TRUST_NOT_CONFIGURED", () => { flags.trust = "empty"; return launch(); });
    await expect("PRIME launch key unusable", 503, "HANDSHAKE_PRIME_KEY_INVALID", () => { flags.trust = "badkey"; return launch(); });
    // Parked fetch-and-check path (resumes when a second platform adopts the service).
    await expect("VEX_PRIME_URL not HTTPS", 503, "HANDSHAKE_PRIME_URL_INVALID", () => {
      flags.trust = "parked"; process.env.VEX_PRIME_URL = "http://prime.example.org"; return launch(); });
    await expect("PRIME identity unreachable", 503, "HANDSHAKE_PRIME_IDENTITY_UNREACHABLE", () => {
      flags.trust = "parked"; process.env.VEX_PRIME_URL = origin; primeIdentity = async () => { throw new Error("down"); }; return launch(); });
    await expect("PRIME identity malformed", 503, "HANDSHAKE_PRIME_IDENTITY_MALFORMED", () => {
      flags.trust = "parked"; process.env.VEX_PRIME_URL = origin; primeIdentity = async () => Response.json({ nope: true }); return launch(); });
    await expect("PRIME identity names another origin", 503, "HANDSHAKE_PRIME_IDENTITY_MISMATCH", () => {
      flags.trust = "parked"; process.env.VEX_PRIME_URL = origin;
      const fp = createHash("sha256").update(Buffer.from(key, "base64url")).digest("hex").slice(0, 16);
      primeIdentity = async () => Response.json({ origin: "https://elsewhere.example.org", launch_key_id: "vex-prime-launch-1", key_state: "provisioned", public_key: key, fingerprint: fp });
      return launch(); });
    for (const [s, c, e] of table) console.info(`LAUNCH_REFUSAL | ${s} | ${c} | ${e}`);
  } finally {
    globalThis.fetch = nativeFetch; registration.restore(); kernelMock.restore();
    await pool.query("DELETE FROM handshake_deliveries WHERE handoff_id=ANY($1::text[])", [handoffs]);
    await new Promise<void>(r => server.close(() => r())); gcs.close(); await pool.end();
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
});

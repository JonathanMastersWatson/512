import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, createPublicKey, generateKeyPairSync, randomUUID, verify } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pool } from "@workspace/db";
import { initializeReturnKey } from "../src/lib/return-key-store";
import { signReturn } from "../src/lib/handoff-auth";
import { serviceIdentity } from "../src/lib/service-identity";

const mode = process.env.HANDSHAKE_KEY_TEST_MODE;
const keyId = "512-handshake-return-1";
const body = JSON.stringify({ protocol: "vex-handshake-return/1", delivery_id: "11111111-1111-4111-8111-111111111111",
  handoff_id: "startup-signature-proof", receipt: {
    declaration_hash: "a".repeat(64), terms_hash: "b".repeat(64), bound_at: "2026-11-09T00:00:00.000Z",
    worksheet_ref: "c".repeat(64), kernel_checksum: "6a644a7cd3e279efe4c77627b5c2bf381c5e3ce11f1341a6f67292265d104834",
    pinned_kernel_version: "512-kernel/1.3.1",
  }, artifacts: [], manifest: {} });

if (mode) {
  // Test-process isolation only. Never a production configuration/HTTP facility.
  const schema = process.env.HANDSHAKE_KEY_TEST_SCHEMA;
  if (schema) {
    if (!/^key_test_[a-f0-9]+$/.test(schema)) throw new Error("Invalid test schema");
    pool.on("connect", client => { void client.query(`SET search_path TO "${schema}"`); });
  }
  try {
    const initialized = await initializeReturnKey();
    const identity = serviceIdentity();
    let headers: ReturnType<typeof signReturn> | null = null;
    let signingStatus = 200;
    try { headers = signReturn(body, "11111111-1111-4111-8111-111111111111"); }
    catch (e) { signingStatus = (e as { status: number }).status; }
    let http: unknown;
    if (mode === "sweep") {
      const { default: app } = await import("../src/app");
      const server = app.listen(0, "127.0.0.1");
      await new Promise<void>(resolve => server.once("listening", resolve));
      const port = (server.address() as { port: number }).port;
      const results: Array<{ path: string; code: number; response: string }> = [];
      for (const [method, path, data] of [
        ["GET", "/identity"],
        ["GET", "/identity?HANDSHAKE_PROVISION_RETURN_KEY=arm"],
        ["GET", "/provision"],
        ["POST", "/provision", {}],
        ["POST", "/launch", {}],
        ["POST", "/completions", {}],
        ["GET", "/deliveries/not-a-uuid"],
        ["GET", `/deliveries/${randomUUID()}`],
        ["GET", `/deliveries/${randomUUID()}/artifacts/pdf`],
        ["POST", `/deliveries/${randomUUID()}/retry`, {}],
        ["GET", "/handoffs/probe/status"],
        ["POST", "/handoffs/probe/delivery-command", { command_envelope: "invalid" }],
        ["GET", "/handoffs/probe/artifacts/pdf"],
      ] as const) {
        const response = await fetch(`http://127.0.0.1:${port}/api/handshake${path}`, {
          method, ...(data ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : {}),
        });
        results.push({ path, code: response.status, response: await response.text() });
      }
      const hidden = (await pool.query("SELECT private_key_pem FROM handshake_return_keys WHERE key_id=$1", [keyId])).rows[0]?.private_key_pem;
      // No assertion prints the hidden value, even on failure.
      assert.ok(!results.some(r => /BEGIN .*PRIVATE KEY/.test(r.response)), "No PEM in responses");
      assert.ok(!hidden || !results.some(r => r.response.includes(hidden)), "No stored private bytes in responses");
      const responseIdentity = JSON.parse(results[0].response);
      assert.deepEqual(responseIdentity, identity);
      const htmlResponse = await fetch(`http://127.0.0.1:${port}/api/handshake/identity`, {
        headers: { Accept: "text/html" },
      });
      const html = await htmlResponse.text();
      assert.equal(htmlResponse.status, 200);
      assert.match(htmlResponse.headers.get("Content-Type") ?? "", /text\/html/);
      assert.match(htmlResponse.headers.get("Vary") ?? "", /Accept/);
      assert.match(html, /512 Handshake/);
      assert.ok(!hidden || !html.includes(hidden), "No private key in HTML");
      if (identity.fingerprint_words) {
        for (const word of identity.fingerprint_words) assert.ok(html.includes(`<li>${word}</li>`));
        assert.ok(html.includes(identity.fingerprint!));
      } else {
        assert.match(html, /Return key not provisioned/);
      }
      assert.equal(results[0].code, 200);
      assert.equal(results[2].code, 404);
      assert.equal(results[3].code, 404);
      http = results.map(({ path, code }) => ({ path, code }));
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
    console.log("KEY_PROBE_RESULT " + JSON.stringify({ initialized, identity, signingStatus,
      body, headers, ...(http ? { http } : {}) }));
  } catch {
    // Deliberately no raw crypto/DB exception detail, even in test output.
    console.log("KEY_PROBE_RESULT " + JSON.stringify({ initializationFailed: true,
      message: "Return key initialization failed; no replacement or fallback key was activated." }));
  } finally {
    await pool.end();
  }
} else {
  after(async () => { await pool.end(); });
  async function isolated(run: (schema: string) => Promise<void>) {
    const schema = `key_test_${randomUUID().replaceAll("-", "")}`;
    await pool.query(`CREATE SCHEMA "${schema}"`);
    await pool.query(`CREATE TABLE "${schema}".handshake_return_keys (LIKE public.handshake_return_keys INCLUDING ALL)`);
    await pool.query(`CREATE TABLE "${schema}".handshake_deliveries (LIKE public.handshake_deliveries INCLUDING ALL)`);
    try { await run(schema); }
    finally { await pool.query(`DROP SCHEMA "${schema}" CASCADE`); }
  }
  async function probe(schema: string, flag?: string, mode = "probe", legacyKey?: string) {
    const env = { ...process.env, HANDSHAKE_KEY_TEST_MODE: mode, HANDSHAKE_KEY_TEST_SCHEMA: schema, NODE_ENV: "production" };
    delete env.HANDSHAKE_RETURN_PRIVATE_KEY;
    delete env.HANDSHAKE_PROVISION_RETURN_KEY;
    if (flag !== undefined) env.HANDSHAKE_PROVISION_RETURN_KEY = flag;
    if (legacyKey) env.HANDSHAKE_RETURN_PRIVATE_KEY = legacyKey;
    return await new Promise<{ result: any; output: string }>((resolve, reject) => {
      const child = spawn(process.execPath, ["--import", "tsx", "tests/startup-return-key.test.ts"], {
        cwd: process.cwd(), env, stdio: ["ignore", "pipe", "pipe"],
      });
      let output = "";
      child.stdout.on("data", d => { output += d; });
      child.stderr.on("data", d => { output += d; });
      const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error("Key test child timed out")); }, 30000);
      child.on("error", reject);
      child.on("exit", code => {
        clearTimeout(timer);
        const line = output.split("\n").find(l => l.startsWith("KEY_PROBE_RESULT "));
        if (code !== 0 || !line) { reject(new Error("Key probe failed (output withheld)")); return; }
        resolve({ result: JSON.parse(line.slice("KEY_PROBE_RESULT ".length)), output });
      });
    });
  }
  function verifyProof(result: any) {
    assert.equal(result.signingStatus, 200);
    const identity = result.identity;
    assert.equal(identity.key_state, "provisioned");
    assert.equal(identity.return_key_id, keyId);
    assert.match(identity.public_key, /^[A-Za-z0-9_-]{43}$/);
    const decoded = Buffer.from(identity.public_key, "base64url");
    assert.equal(decoded.length, 32);
    assert.equal(identity.fingerprint, createHash("sha256").update(decoded).digest("hex").slice(0, 16));
    const publicKey = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: identity.public_key }, format: "jwk" });
    assert.ok(verify(null, Buffer.from(result.body), publicKey, Buffer.from(result.headers["X-VEX-Signature"], "base64url")));
    assert.equal(result.headers["X-VEX-Key-Id"], keyId);
  }
  test("local filed contract bytes pinned; tests need no repo fetch", async () => {
    const text = await readFile("../../docs/handshake-service-wire-contract.md", "utf8");
    const section = text.split("<!-- BEGIN FILED CONTRACT -->\n")[1].split("<!-- END FILED CONTRACT -->")[0];
    assert.equal(createHash("sha256").update(section).digest("hex"),
      "6f89818a83ab238dc38cbebdcc217aa517b4af404a91c46f6ccab4c4e66f4b13");
    for (let i = 1; i <= 7; i++) assert.ok(section.includes(`### ${i}.`));
  });
  test("explicit non-arm fallback restart remains absent, identity null and signing 503", async () => isolated(async schema => {
    for (let i = 0; i < 2; i++) {
      const { result } = await probe(schema, "wait");
      assert.equal(result.initialized.outcome, "not_armed");
      assert.equal(result.identity.key_state, "not_provisioned");
      assert.equal(result.identity.public_key, null);
      assert.equal(result.identity.fingerprint, null);
      assert.equal(result.identity.fingerprint_words, null);
      assert.equal(result.signingStatus, 503);
    }
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM "${schema}".handshake_return_keys`)).rows[0].n, 0);
  }));
  test("explicit non-arm values wait; HTTP query cannot override fallback configuration", async () => isolated(async schema => {
    for (const flag of ["", "ARM", "true", "arm "]) {
      const { result } = await probe(schema, flag);
      assert.equal(result.identity.key_state, "not_provisioned");
    }
    const { result } = await probe(schema, "wait", "sweep");
    assert.equal(result.identity.key_state, "not_provisioned");
    assert.ok(result.http.some((r: any) => r.path.includes("?") && r.code === 200));
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM "${schema}".handshake_return_keys`)).rows[0].n, 0);
  }));
  test("NO variable on empty store provisions once; fresh restart preserves fingerprint and both signatures verify", async () => isolated(async schema => {
    const a = (await probe(schema)).result, b = (await probe(schema)).result;
    assert.equal(a.initialized.outcome, "provisioned_now");
    assert.equal(b.initialized.outcome, "already_provisioned");
    verifyProof(a); verifyProof(b);
    assert.equal(a.identity.fingerprint, b.identity.fingerprint);
    assert.equal(a.identity.public_key, b.identity.public_key);
    assert.deepEqual(a.identity.fingerprint_words, b.identity.fingerprint_words);
    assert.equal(a.identity.fingerprint_words.length, 6);
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM "${schema}".handshake_return_keys`)).rows[0].n, 1);
    console.log("NO_FLAG_RESTART_PROOF " + JSON.stringify({
      first: a.initialized.outcome, second: b.initialized.outcome,
      fingerprint_before: a.identity.fingerprint, fingerprint_after: b.identity.fingerprint,
      fingerprint_words: a.identity.fingerprint_words, both_signatures_verified: true,
    }));
  }));
  test("armed startup provisions one persistent pair and serves a verifying public identity", async () => isolated(async schema => {
    const { result } = await probe(schema, "arm");
    assert.equal(result.initialized.outcome, "provisioned_now");
    verifyProof(result);
    const row = (await pool.query(`SELECT public_key,fingerprint FROM "${schema}".handshake_return_keys`)).rows[0];
    assert.equal(row.public_key, result.identity.public_key);
    assert.equal(row.fingerprint, result.identity.fingerprint);
  }));
  test("fresh processes with arm still set do not regenerate and both signatures verify", async () => isolated(async schema => {
    const a = (await probe(schema, "arm")).result, b = (await probe(schema, "arm")).result;
    verifyProof(a); verifyProof(b);
    assert.equal(b.initialized.outcome, "already_provisioned");
    assert.equal(b.initialized.message, "Return key already provisioned; startup provisioning is inert.");
    assert.equal(a.identity.public_key, b.identity.public_key);
    assert.equal(a.identity.fingerprint, b.identity.fingerprint);
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM "${schema}".handshake_return_keys`)).rows[0].n, 1);
  }));
  test("flag removal and restart preserve the same key and signing", async () => isolated(async schema => {
    const a = (await probe(schema, "arm")).result, b = (await probe(schema)).result;
    verifyProof(a); verifyProof(b);
    assert.equal(b.initialized.outcome, "already_provisioned");
    assert.equal(a.identity.public_key, b.identity.public_key);
    assert.equal(a.identity.fingerprint, b.identity.fingerprint);
  }));
  test("concurrent armed processes serialize; exactly one generates and persists", async () => isolated(async schema => {
    const attempts = await Promise.all([probe(schema, "arm"), probe(schema, "arm"), probe(schema, "arm")]);
    assert.equal(attempts.filter(a => a.result.initialized.outcome === "provisioned_now").length, 1);
    for (const { result } of attempts) {
      verifyProof(result);
      assert.equal(result.identity.public_key, attempts[0].result.identity.public_key);
    }
  }));
  test("pre-existing configured key makes arm inert; never generates a replacement", async () => isolated(async schema => {
    const pair = generateKeyPairSync("ed25519");
    const pem = pair.privateKey.export({ format: "pem", type: "pkcs8" }).toString();
    const { result, output } = await probe(schema, "arm", "probe", pem);
    verifyProof(result);
    assert.equal(result.initialized.outcome, "already_provisioned");
    assert.equal(result.identity.public_key, pair.publicKey.export({ format: "jwk" }).x);
    assert.ok(!output.includes(pem), "No private key output");
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM "${schema}".handshake_return_keys`)).rows[0].n, 0);
  }));
  test("corrupt stored key metadata stops startup; arm never repairs or replaces", async () => isolated(async schema => {
    await probe(schema, "arm");
    await pool.query(`UPDATE "${schema}".handshake_return_keys SET fingerprint='invalid'`);
    const { result, output } = await probe(schema, "arm");
    assert.equal(result.initializationFailed, true);
    assert.ok(!output.includes("BEGIN PRIVATE KEY"), "No private key on corrupt-store failure");
    assert.equal((await pool.query(`SELECT fingerprint FROM "${schema}".handshake_return_keys`)).rows[0].fingerprint, "invalid");
  }));
  test("unavailable persistent table stops instead of generating an ephemeral fallback", async () => isolated(async schema => {
    await pool.query(`DROP TABLE "${schema}".handshake_return_keys`);
    const { result } = await probe(schema, "arm");
    assert.equal(result.initializationFailed, true);
  }));
  test("failed insert rolls back; DB error row detail never escapes", async () => isolated(async schema => {
    await pool.query(`ALTER TABLE "${schema}".handshake_return_keys ADD CONSTRAINT test_refusal CHECK (false)`);
    const { result, output } = await probe(schema, "arm");
    assert.equal(result.initializationFailed, true);
    assert.ok(!/BEGIN .*PRIVATE KEY|private_key_pem|Failing row/.test(output), "No DB key/error detail output");
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM "${schema}".handshake_return_keys`)).rows[0].n, 0);
  }));
  test("identity, endpoint/error paths and logs contain no private key; provisioning routes absent", async () => isolated(async schema => {
    const { result, output } = await probe(schema, "arm", "sweep");
    verifyProof(result);
    const hidden = (await pool.query(`SELECT private_key_pem FROM "${schema}".handshake_return_keys`)).rows[0].private_key_pem;
    assert.ok(!output.includes(hidden), "Stored private key is not output");
    assert.ok(!/BEGIN .*PRIVATE KEY/.test(output), "No PEM markers in response/log/error output");
    assert.equal(result.http.length, 13);
  }));
}

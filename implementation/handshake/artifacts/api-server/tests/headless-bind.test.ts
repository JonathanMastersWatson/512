import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign, verify } from "node:crypto";
import { CORE_FIELDS, validateBindRecord, verifyBindRecordHash } from "@workspace/kernel-512";
import { validateCarriedAnswers } from "../src/lib/carried-answers";
import { digest } from "../src/lib/handoff-auth";
import { prepareHeadless, bindHeadlessly } from "../src/lib/headless-bind";
import { adoptingPlatform, PlatformRegistrationConflict } from "../src/lib/platform-registration";

const prime = generateKeyPairSync("ed25519"), service = generateKeyPairSync("ed25519");
const origin = "https://prime-headless.example.org", ownOrigin = "https://handshake-headless.example.org";
const key = prime.publicKey.export({ format: "jwk" }).x!;
const stringAnswers = {
  artifact_name: "Headless synthetic channel", accountable_party: "Synthetic publisher",
  authority_basis: "Owned", identity_verification: "self_asserted", access: "Open to all",
  exit_notice: "Email the human; effective on receipt; past receipts stay valid.",
  counterparty_exit_path: "Email the human to cancel.",
  "terms.counterparty_class": "Individual", "terms.equality": "Identical for all parties",
  "change.notice_method": "Email to all parties", escalation_contact: "operator@example.org",
};
function answers(): Record<string, unknown> {
  return { ...Object.fromEntries(CORE_FIELDS.filter(f => f.tier === "DEEP" && f.id !== "entity.human_contact").map(f => [f.id, { declined: true }])),
    ...stringAnswers };
}
function claims(a = answers()) {
  const handoff = randomUUID(), iat = Math.floor(Date.now() / 1000);
  return { handoff_id: handoff, return_destination: `${origin}/api/vex/worksheet/handoffs/${handoff}/return`,
    aud: "512-handshake" as const, iat, exp: iat + 1800, jti: randomUUID(),
    declaration_complete: true, answers: a, consent: {
      consent_given: true as const, consent_text: "I consent to bind the completed declaration and terms.",
      consented_at: new Date().toISOString(), consented_by: "Synthetic publisher", onboarding_non_coercive: true,
    } };
}
function jws(data: object, typ = "VEX-LAUNCH", signingKey = prime.privateKey) {
  const h = Buffer.from(JSON.stringify({ alg: "EdDSA", typ, kid: "vex-prime-launch-1" })).toString("base64url");
  const p = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${h}.${p}.${sign(null, Buffer.from(`${h}.${p}`), signingKey).toString("base64url")}`;
}
test("headless structured validation", async t => {
  await t.test("entity.jurisdiction accepts Ontario, Canada as plain text", () => {
    for (const structured of [false, true])
      assert.deepEqual(validateCarriedAnswers({ "entity.jurisdiction": "Ontario, Canada" }, structured),
        [{ id: "entity.jurisdiction", state: "declared_value", value: "Ontario, Canada" }]);
  });
  for (const id of ["terms.reference_uri", "change.changelog_url", "support.status_page_url"]) {
    await t.test(`${id} accepts HTTP(S) and preserves the non-URL refusal`, () => {
      for (const structured of [false, true]) {
        for (const value of ["http://example.org/terms", "https://example.org/terms"])
          assert.equal(validateCarriedAnswers({ [id]: value }, structured)[0].value, value);
        for (const value of ["not a URL", "ftp://example.org/terms"])
          assert.throws(() => validateCarriedAnswers({ [id]: value }, structured),
            (error: unknown) => error instanceof Error
              && "status" in error && error.status === 422
              && error.message === `Invalid carried answer for ${id}: a public HTTP(S) address is required. Nothing bound.`);
      }
    });
  }
  await t.test("all four metric units come from the kernel; metric/date metadata is carried", () => {
    for (const id of ["access.approval_sla", "exit.notice_period_days", "change.notice_period_days", "support.response_sla"]) {
      const field = validateCarriedAnswers({ [id]: { metric: 3.5, as_of: "2026-11-14" } }, true)[0];
      assert.equal(field.value, "3.5"); assert.equal(field.as_of_date, "2026-11-14");
    }
    assert.equal(validateCarriedAnswers({ "access.approval_sla": { metric: 1e-7, as_of: "2026-11-14" } }, true)[0].value, "0.0000001");
  });
  await t.test("invalid dates, negative metrics, claim-supplied units and other shapes are refused by field name", () => {
    for (const v of [{ metric: -1, as_of: "2026-11-14" }, { metric: 2, as_of: "2026-02-30" },
      { metric: 2, as_of: "2026-11-14", unit: "invented" }, null, false, { value: "2" }])
      assert.throws(() => validateCarriedAnswers({ "access.approval_sla": v }, true), /access.approval_sla/);
  });
  await t.test("sensitive identifiers require verified plus publisher-supplied evidence", () => {
    for (const id of ["entity.registration_number", "identity.lei", "identity.duns", "entity.business_license"]) {
      for (const verification of ["self_asserted", "verifiable", "verified"]) {
        assert.throws(() => validateCarriedAnswers({ [id]: { identifier: "sensitive", verification } }, true), new RegExp(id));
      }
      const result = validateCarriedAnswers({ [id]: {
        identifier: "sensitive", verification: "verified", evidence_ref: "publisher:registry-check",
      } }, true)[0];
      assert.equal(result.evidence_ref, "publisher:registry-check");
    }
  });
  await t.test("non-sensitive identifiers allow unverified forms but verified always needs evidence", () => {
    for (const id of ["rights.chain_of_title_hash", "content.editorial_policy_hash"]) {
      for (const verification of ["self_asserted", "verifiable"])
        assert.equal(validateCarriedAnswers({ [id]: { identifier: "a".repeat(64), verification } }, true).length, 1);
      assert.throws(() => validateCarriedAnswers({ [id]: {
        identifier: "a".repeat(64), verification: "verified", evidence_ref: " ",
      } }, true), /evidence_ref/);
    }
  });
  await t.test("DEEP declines are explicit nulls; CORE declines, extra keys and unknown IDs refuse", () => {
    assert.equal(validateCarriedAnswers({ "entity.legal_type": { declined: true } }, true)[0].state, "declared_null");
    assert.throws(() => validateCarriedAnswers({ accountable_party: { declined: true } }, true), /CORE/);
    assert.throws(() => validateCarriedAnswers({ unknown: "value" }, true), /unknown/);
    assert.throws(() => validateCarriedAnswers({ "entity.legal_type": { declined: true, other: 1 } }, true), /entity.legal_type/);
  });
  await t.test("all 14 CORE and every DEEP are required, except service-generated terms fields", () => {
    assert.equal(CORE_FIELDS.filter(f => f.tier === "CORE").length, 14);
    assert.equal(prepareHeadless(claims()).fields.length, 35);
    for (const id of ["identity_verification", "counterparty_exit_path", "terms.counterparty_class", "terms.equality", "entity.jurisdiction"]) {
      const a = answers(); delete a[id];
      assert.throws(() => prepareHeadless(claims(a)), new RegExp(id));
    }
    assert.throws(() => prepareHeadless(claims({ ...answers(), "terms.hash": "a".repeat(64) })), /terms.hash/);
  });
  await t.test("headless consent must be explicit and cannot be replaced by declaration_complete", () => {
    for (const consent of [undefined, {}, { ...claims().consent, consent_given: false }])
      assert.throws(() => prepareHeadless({ ...claims(), consent }), /consent/);
  });
});

test("headless signed HTTP launch binds, hosts terms and holds immutable documents", async t => {
  const previousBase = process.env.HANDSHAKE_PUBLIC_BASE_URL;
  const previousPrivate = process.env.HANDSHAKE_RETURN_PRIVATE_KEY;
  process.env.HANDSHAKE_PUBLIC_BASE_URL = ownOrigin;
  process.env.HANDSHAKE_RETURN_PRIVATE_KEY = service.privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  const registration = mock.module("../src/lib/platform-registration.ts", { namedExports: {
    adoptingPlatform, PlatformRegistrationConflict, registeredPrimeTrust: () => ({ origin, key }),
  } });
  const { default: app } = await import("../src/app");
  const { pumpDeliveries } = await import("../src/routes/handshake");
  const { pool } = await import("@workspace/db");
  const { readArtifact } = await import("../src/lib/agreement-storage");
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const nativeFetch = globalThis.fetch, ids: string[] = [];
  let sends = 0, ownFetches = 0, corrupt = false;
  const copies: Array<{ kind: string; bytes: number; sha256: string }> = [];
  globalThis.fetch = async (url, init) => {
    const address = String(url);
    // Test-only public-origin mapping: a real HTTP request exercises our serving
    // route and App Storage. This is NOT evidence of deployed public reachability.
    if (address.startsWith(ownOrigin + "/api/handshake/terms/")) {
      ownFetches++;
      if (corrupt) return new Response("altered", { headers: { "Content-Type": "text/plain" } });
      return nativeFetch(address.replace(ownOrigin, base), init);
    }
    if (address.startsWith(origin + "/api/vex/")) {
      sends++;
      const raw = String(init?.body), h = new Headers(init?.headers), body = JSON.parse(raw);
      assert.ok(verify(null, Buffer.from(raw), service.publicKey, Buffer.from(h.get("X-VEX-Signature")!, "base64url")));
      for (const a of body.artifacts) {
        const response = await nativeFetch(`${base}/api/handshake/handoffs/${body.handoff_id}/artifacts/${a.kind}`, {
          headers: { "X-VEX-Handoff-Id": body.handoff_id, "X-VEX-Delivery-Id": body.delivery_id },
        });
        assert.equal(response.status, 200);
        const bytes = Buffer.from(await response.arrayBuffer());
        assert.equal(bytes.length, a.bytes); assert.equal(digest(bytes), a.sha256);
        copies.push({ kind: a.kind, bytes: bytes.length, sha256: digest(bytes) });
      }
      return Response.json({ status: "filed", handoff_id: body.handoff_id, delivery_id: body.delivery_id });
    }
    throw new Error("Unexpected outgoing request in test.");
  };
  const post = async (path: string, body: object) => {
    const response = await nativeFetch(`${base}/api/handshake/${path}`, { method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() as any };
  };
  const launch = async (c = claims()) => {
    ids.push(c.handoff_id);
    return { c, result: await post(`handoffs/${c.handoff_id}/launch`, { launch_envelope: jws(c) }) };
  };
  let completed: Awaited<ReturnType<typeof launch>>, stored: any;
  try {
    await t.test("complete signed launch without human_contact binds its escalation_contact mirror", async () => {
      const a = answers();
      assert.equal(Object.hasOwn(a, "entity.human_contact"), false);
      a["entity.legal_type"] = "Individual";
      a["access.approval_sla"] = { metric: 2, as_of: "2026-11-14" };
      a["support.response_sla"] = { metric: 4, as_of: "2026-11-14" };
      const carried = { ...claims(a), channel_name: "Signed channel name", account_name: "Signed account name" };
      carried.consent.consent_text = "  I consent to bind the completed declaration and terms.\n";
      completed = await launch(carried);
      assert.equal(completed.result.status, 202, JSON.stringify(completed.result.body));
      stored = (await pool.query("SELECT * FROM handshake_deliveries WHERE handoff_id=$1", [completed.c.handoff_id])).rows[0];
      assert.equal(stored.state, "awaiting_delivery_command");
      assert.equal(stored.metadata.snapshot.record.fields.length, 39);
      const mirroredContact = stored.metadata.snapshot.record.fields.find((f: any) => f.id === "entity.human_contact");
      assert.equal(mirroredContact.state, "declared_value");
      assert.equal(mirroredContact.value, a.escalation_contact);
      assert.ok((await validateBindRecord(stored.metadata.snapshot.record)).ok);
      assert.ok(await verifyBindRecordHash(stored.metadata.snapshot.record));
      assert.ok(Object.values(stored.metadata.checks.results).every(Boolean));
      assert.equal(stored.metadata.snapshot.record.attestations.onboarding.evidence_ref, completed.c.handoff_id);
      assert.deepEqual(stored.metadata.consent, completed.c.consent);
      assert.equal(stored.metadata.snapshot.agreement_context.channel_name, "Signed channel name");
      assert.equal(stored.metadata.snapshot.agreement_context.account_name, "Signed account name");
      assert.deepEqual(stored.metadata.snapshot.agreement_context.consent, completed.c.consent);
      assert.equal(stored.metadata.snapshot.agreement_context.witnessing, "unwitnessed");
      const metric = (id: string) => stored.metadata.snapshot.record.fields.find((f: any) => f.id === id).value;
      assert.equal(metric("access.approval_sla").unit, "days");
      assert.equal(metric("support.response_sla").unit, "hours");
      assert.equal(stored.metadata.snapshot.record.fields.find((f: any) => f.id === "entity.jurisdiction").state, "declared_null");
      const terms = await globalThis.fetch(stored.metadata.retrieval.uri);
      const bytes = Buffer.from(await terms.arrayBuffer());
      assert.equal(digest(bytes), stored.metadata.retrieval.sha256);
      assert.equal(bytes.toString("utf8"), stored.metadata.snapshot.terms.text);
      assert.ok(ownFetches >= 2); assert.equal(sends, 0); assert.equal(stored.next_attempt, null);
    });
    await t.test("a headless bind declaring a sensitive identifier is refused by name under 0.5 (value never retained, never printed)", async () => {
      const a = answers();
      a["entity.registration_number"] = { identifier: "PRIVATE-SYNTHETIC-ID", verification: "verified", evidence_ref: "publisher:registry-check" };
      const refused = await launch(claims(a));
      assert.equal(refused.result.status, 422, JSON.stringify(refused.result.body));
      assert.equal((refused.result.body as any).code, "AGREEMENT_IDENTIFIER_VALUE_NOT_RETAINED");
      const row = (await pool.query("SELECT * FROM handshake_deliveries WHERE handoff_id=$1", [refused.c.handoff_id])).rows[0];
      if (row) {
        assert.equal(row.metadata.artifacts, undefined);
      }
    });
    await t.test("documents generated once, contain matching receipt, and exclude sensitive raw identifiers", async () => {
      const receipt = JSON.parse(stored.metadata.body).receipt;
      for (const a of stored.metadata.artifacts) {
        const bytes = await readArtifact(a);
        assert.equal(digest(bytes), a.sha256);
        if (a.kind === "json" || a.kind === "vko") {
          const text = bytes.toString("utf8");
          assert.ok(!text.includes("PRIVATE-SYNTHETIC-ID"));
          for (const value of Object.values(receipt)) assert.ok(text.includes(String(value)));
        } else assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
      }
      const again = await post(`handoffs/${completed.c.handoff_id}/launch`, { launch_envelope: jws(completed.c) });
      assert.equal(again.status, 409);
      const after = (await pool.query("SELECT * FROM handshake_deliveries WHERE id=$1", [stored.id])).rows[0];
      assert.deepEqual(after, stored);
    });
    await t.test("signed bind status sees bound=true without pickup or browser work", async () => {
      const iat = Math.floor(Date.now() / 1000);
      const envelope = jws({ handoff_id: completed.c.handoff_id, aud: "512-handshake", iss: origin,
        iat, exp: iat + 120, jti: randomUUID() }, "VEX-HANDOFF-STATUS");
      const response = await nativeFetch(`${base}/api/handshake/handoffs/${completed.c.handoff_id}/status`, {
        headers: { Origin: origin, "X-VEX-Status-Envelope": envelope },
      });
      const body = await response.json() as any;
      assert.equal(body.bound, true); assert.equal(body.state, "awaiting_delivery_command");
      assert.equal(body.artifacts.length, 3); // PDF, JSON and VKO
    });
    await t.test("unchanged signed command returns byte-identical artifacts to a synthetic PRIME receiver", async () => {
      const iat = Math.floor(Date.now() / 1000);
      const envelope = jws({ handoff_id: completed.c.handoff_id, aud: "512-handshake", iss: origin,
        iat, exp: iat + 120, jti: randomUUID() }, "VEX-DELIVERY-COMMAND");
      const response = await post(`handoffs/${completed.c.handoff_id}/delivery-command`, { command_envelope: envelope });
      assert.equal(response.status, 202);
      await pumpDeliveries();
      assert.equal(sends, 1);
      assert.equal((await pool.query("SELECT state FROM handshake_deliveries WHERE id=$1", [stored.id])).rows[0].state, "filed");
      assert.equal(copies.length, 3); // PDF, JSON and VKO
      console.info("HEADLESS_SYNTHETIC_ARTIFACT_EVIDENCE", JSON.stringify(copies));
    });
    await t.test("hosted-door binder hashes retrieved exact text and preserves publisher version (test loader)", async () => {
      const c = claims({ ...answers(), "terms.reference_uri": "https://publisher.example.org/terms", "terms.version": "publisher-v3" });
      ids.push(c.handoff_id);
      const id = randomUUID();
      await pool.query(`INSERT INTO handshake_deliveries (id,handoff_id,launch_jti,access_hash,state,metadata)
        VALUES ($1,$2,$3,$4,'generating',$5)`, [id, c.handoff_id, c.jti, digest(randomUUID()), { launch: c, launchEnvelope: jws(c) }]);
      let loaded = 0;
      await bindHeadlessly(id, c, prepareHeadless(c), async uri => {
        assert.equal(uri, c.answers["terms.reference_uri"]); loaded++;
        // Test loader uses real HTTP to obtain an exact text fixture. The production
        // default remains the unchanged SSRF-protected retrieveTerms implementation.
        const response = await nativeFetch(stored.metadata.retrieval.uri.replace(ownOrigin, base));
        return await response.text();
      });
      const row = (await pool.query("SELECT * FROM handshake_deliveries WHERE id=$1", [id])).rows[0];
      assert.equal(loaded, 1); assert.equal(row.state, "awaiting_delivery_command");
      assert.equal(row.metadata.snapshot.terms.door, "existing");
      assert.equal(row.metadata.snapshot.record.terms_references[0].version, "publisher-v3");
      assert.equal(row.metadata.snapshot.record.terms_references[0].hash, digest(Buffer.from(row.metadata.snapshot.terms.text)));
      assert.equal(row.metadata.generatedTerms, undefined);
    });
    await t.test("missing required escalation_contact refuses 422 naming the field and stores no bind", async () => {
      const a = answers(); delete a.escalation_contact;
      const { c, result } = await launch(claims(a));
      assert.equal(result.status, 422);
      assert.match(result.body.error, /Incomplete declaration: escalation_contact \(CORE value required\)/);
      assert.doesNotMatch(result.body.error, /entity\.human_contact/);
      assert.equal((await pool.query("SELECT id FROM handshake_deliveries WHERE handoff_id=$1", [c.handoff_id])).rowCount, 0);
    });
    await t.test("invalid complete answers, missing consent, forged envelope and failed check_1 bind nothing", async () => {
      for (const alteration of [
        (c: any) => { delete c.answers.identity_verification; },
        (c: any) => { delete c.answers["entity.jurisdiction"]; },
        (c: any) => { c.answers.unknown_id = "bad"; },
        (c: any) => { c.answers["entity.legal_type"] = "Not canonical"; },
        (c: any) => { c.answers["entity.registration_number"] = { identifier: "x", verification: "self_asserted" }; },
        (c: any) => { delete c.consent; },
        (c: any) => { c.consent.consent_given = false; },
        (c: any) => { c.consent.onboarding_non_coercive = false; },
      ]) {
        const c = claims(); alteration(c);
        const { result } = await launch(c);
        assert.equal(result.status, 422, JSON.stringify(result.body));
        assert.equal((await pool.query("SELECT id FROM handshake_deliveries WHERE handoff_id=$1", [c.handoff_id])).rowCount, 0);
      }
      const c = claims(); ids.push(c.handoff_id);
      assert.equal((await post(`handoffs/${c.handoff_id}/launch`, { launch_envelope: jws(c, "VEX-LAUNCH", service.privateKey) })).status, 401);
    });
    await t.test("public retrieval mismatch refuses bind; unavailable hosted terms and missing own URL fail honestly", async () => {
      corrupt = true;
      const mismatch = await launch();
      assert.equal(mismatch.result.status, 422); assert.match(mismatch.result.body.error, /hash mismatch/);
      assert.equal((await pool.query("SELECT id FROM handshake_deliveries WHERE handoff_id=$1", [mismatch.c.handoff_id])).rowCount, 0);
      corrupt = false;
      const hosted = await launch(claims({ ...answers(), "terms.reference_uri": "https://127.0.0.1/terms", "terms.version": "v1" }));
      assert.equal(hosted.result.status, 422); assert.match(hosted.result.body.error, /Door 2/);
      delete process.env.HANDSHAKE_PUBLIC_BASE_URL;
      const missing = await launch(); assert.equal(missing.result.status, 503);
      assert.match(missing.result.body.error, /HANDSHAKE_PUBLIC_BASE_URL/);
      process.env.HANDSHAKE_PUBLIC_BASE_URL = ownOrigin;
    });
    await t.test("without declaration_complete a launch remains unbound and pickup works", async () => {
      const c: any = claims(stringAnswers); delete c.declaration_complete; delete c.consent;
      const { result } = await launch(c);
      assert.equal(result.status, 202);
      const row = (await pool.query("SELECT * FROM handshake_deliveries WHERE handoff_id=$1", [c.handoff_id])).rows[0];
      assert.equal(row.state, "launched"); assert.equal(row.record_hash, null);
      const picked = await post(`handoffs/${c.handoff_id}/pickup`, { pickup_token: result.body.pickup_token });
      assert.equal(picked.status, 200); assert.deepEqual(picked.body.answers, stringAnswers);
    });
  } finally {
    globalThis.fetch = nativeFetch; registration.restore();
    await pool.query("DELETE FROM handshake_deliveries WHERE handoff_id=ANY($1::text[])", [ids]);
    await new Promise<void>(resolve => server.close(() => resolve())); await pool.end();
    if (previousBase === undefined) delete process.env.HANDSHAKE_PUBLIC_BASE_URL; else process.env.HANDSHAKE_PUBLIC_BASE_URL = previousBase;
    if (previousPrivate === undefined) delete process.env.HANDSHAKE_RETURN_PRIVATE_KEY; else process.env.HANDSHAKE_RETURN_PRIVATE_KEY = previousPrivate;
  }
});

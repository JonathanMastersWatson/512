import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { CORE_FIELDS } from "@workspace/kernel-512";
import { composeAgreementVko, recomputeVkoContentHash, COMPOSER_VERSION, SCHEMA_PRIME_PIN } from "../src/lib/agreement-vko";
import { returnBody, completeArtifactSet } from "../src/lib/return-delivery";
import type { Artifact } from "../src/lib/agreement-storage";

const sha = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
const fixture = async () => JSON.parse(await readFile(new URL("./fixtures/agreement-826204a4.json", import.meta.url), "utf8"));
const schemaUrl = new URL("../../handshake/public/schema-prime/core.v5.json", import.meta.url);
// Handoff 826204a4 as FILED (production-verified 2026-11-25, operator commission 2026-11-26).
const FILED = {
  pdf: { sha256: "fb59322775834023af49adf4f869e4cd134ce4b3ddd4330e86549f8c954bab2e", bytes: 24628 },
  json: { sha256: "9d471b12856bb2aaa8b81e4922a7c6d2ce3da486060929ba2a620c57f9d50495", bytes: 15544 },
};
const input = async () => { const f = await fixture(); return { record: f.record, termsText: f.termsText, issued: FILED }; };
// Postgres jsonb reorders object keys; a held record must compose to the same bytes regardless.
function reorder(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reorder);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, reorder(v)]));
  return value;
}

test("VKO determinism: 100 compositions of the same record produce one SHA-256", async () => {
  const i = await input(), hashes = new Set<string>();
  for (let n = 0; n < 100; n++) hashes.add((await composeAgreementVko(i)).sha256);
  assert.equal(hashes.size, 1);
  const reordered = await composeAgreementVko({ ...i, record: reorder(i.record) as typeof i.record });
  assert.equal(reordered.sha256, [...hashes][0], "key order of the held record must not change the VKO");
});

test("VKO validates against the pinned Schema PRIME core copy; content hash recomputes from VKO + core alone", async () => {
  const out = await composeAgreementVko(await input());
  const schemaBytes = await readFile(schemaUrl);
  assert.equal(sha(schemaBytes), SCHEMA_PRIME_PIN);
  const vko = JSON.parse(out.bytes.toString("utf8"));
  const ajv = new Ajv2020({ strict: false, allErrors: true }); addFormats(ajv);
  assert.equal(ajv.validate(JSON.parse(schemaBytes.toString("utf8")), vko), true, ajv.errorsText());
  assert.equal(vko.schema_hash, `sha256:${SCHEMA_PRIME_PIN}`);
  assert.equal(recomputeVkoContentHash(vko), vko.content_hash);
  const tampered = structuredClone(vko); tampered.claims[0].statement += " (altered)";
  assert.notEqual(recomputeVkoContentHash(tampered), vko.content_hash);
  // Core anatomy: passages resolve into the normalised text; claims and evidence resolve to passages.
  const text = vko.passages.map((p: { text: string }) => p.text).join("\n");
  assert.equal(vko.normalized_hash, `sha256:${sha(text)}`);
  const points = [...text];
  for (const p of vko.passages) assert.equal(points.slice(p.char_start, p.char_end).join(""), p.text);
  const ids = new Set(vko.passages.map((p: { id: string }) => p.id)), evd = new Set(vko.evidence.map((e: { id: string }) => e.id));
  for (const c of vko.claims) { assert.ok(ids.has(c.passage_refs[0])); assert.ok(evd.has(c.evidence_refs[0])); }
  assert.deepEqual(vko.sections.slice(1, 7).map((s: { heading: string }) => s.heading),
    ["1 ACCOUNTABILITY", "2 PARTICIPATION", "3 EXIT", "4 TERMS", "5 CHANGE NOTICE", "6 HUMAN ESCALATION"]);
});

test("VKO provenance is COMPOSED from the record and carries the six receipt values", async () => {
  const i = await input(), vko = (await composeAgreementVko(i)).vko as any;
  assert.equal(vko.x_512_vko.provenance.method, "COMPOSED");
  assert.equal(vko.x_512_vko.provenance.composer_version, COMPOSER_VERSION);
  assert.match(vko.x_512_vko.provenance.statement, /Not a conversion of the PDF and not an extraction/);
  assert.deepEqual(vko.x_512_vko.receipt, {
    declaration_hash: i.record.record_hash, terms_hash: i.record.attestations.onboarding.terms_hash,
    bound_at: i.record.bound_at, worksheet_ref: i.record.worksheet_checksum,
    kernel_checksum: i.record.kernel_checksum, pinned_kernel_version: i.record.kernel_version,
  });
  const artifact = vko.claims.find((c: any) => c.x_field_id === "artifact_name");
  assert.equal(artifact.statement, "Artifact name: The Machine Speed Papers — Series");
});

test("VKO composition refuses altered terms, a tampered record and missing issued hashes", async () => {
  const i = await input();
  await assert.rejects(composeAgreementVko({ ...i, termsText: i.termsText + "\n" }), /VKO_TERMS_HASH_MISMATCH/);
  const tampered = structuredClone(i.record); tampered.fields[0].value = "Closed";
  await assert.rejects(composeAgreementVko({ ...i, record: tampered }), /VKO_RECORD_INVALID/);
  await assert.rejects(composeAgreementVko({ ...i, issued: { ...FILED, json: { sha256: "", bytes: 0 } } }), /VKO_ISSUED_HASH_MISSING/);
});

test("return manifest carries three artifact hashes; complete sets are the three or the legacy two", () => {
  const a = (kind: Artifact["kind"]): Artifact => ({ kind, artifact_id: randomUUID(), sha256: kind.padEnd(64, "0").replace(/[^a-f0-9]/g, "a"),
    bytes: 10, content_type: "application/json", objectPath: "/b/x" });
  const three = [a("pdf"), a("json"), a("vko")];
  const receipt = { declaration_hash: "a".repeat(64), terms_hash: "b".repeat(64), bound_at: "2026-11-26T00:00:00.000Z",
    worksheet_ref: "w", kernel_checksum: "k", pinned_kernel_version: "1" } as never;
  const body = JSON.parse(returnBody(randomUUID(), "h", receipt, three));
  assert.equal(body.manifest.vko_sha256, three[2].sha256); assert.equal(body.manifest.vko_bytes, 10);
  assert.equal(body.artifacts.length, 3);
  const legacy = JSON.parse(returnBody(randomUUID(), "h", receipt, three.slice(0, 2)));
  assert.equal("vko_sha256" in legacy.manifest, false);
  assert.equal(completeArtifactSet(three), true); assert.equal(completeArtifactSet(three.slice(0, 2)), true);
  assert.equal(completeArtifactSet([three[0], three[2]]), false); assert.equal(completeArtifactSet([...three, a("vko")]), false);
});

// In-memory App Storage double so bind and supplement paths run without the Replit sidecar.
const objects = new Map<string, Buffer>();
const storage = mock.module("../src/lib/agreement-storage.ts", { namedExports: {
  ARTIFACT_CONTENT_TYPES: { pdf: "application/pdf", json: "application/json", vko: "application/json" },
  storeArtifact: async (kind: string, bytes: Buffer) => {
    const artifact_id = randomUUID(), objectPath = `/test-bucket/agreements/${artifact_id}`;
    objects.set(objectPath, Buffer.from(bytes));
    return { kind, artifact_id, sha256: sha(bytes), bytes: bytes.length,
      content_type: kind === "pdf" ? "application/pdf" : "application/json", objectPath };
  },
  readArtifact: async (a: Artifact) => {
    const bytes = objects.get(a.objectPath);
    if (!bytes || sha(bytes) !== a.sha256) throw new Error("Stored artifact integrity failed.");
    return bytes;
  },
  storeGeneratedTerms: async () => { throw new Error("not used"); },
  readGeneratedTerms: async () => { throw new Error("not used"); },
  discardUnboundGeneratedTerms: async () => {},
} });

test("bind and supplement paths (in-memory storage, real database)", async t => {
  const { pool } = await import("@workspace/db");
  const { prepareHeadless, bindHeadlessly } = await import("../src/lib/headless-bind");
  const { fileSupplementaryVko } = await import("../src/lib/vko-supplement");
  const ids: string[] = [];
  try {
    await t.test("headless bind holds PDF, JSON and VKO together at awaiting_delivery_command", async () => {
      const handoff = randomUUID(), iat = Math.floor(Date.now() / 1000), id = randomUUID(); ids.push(id);
      const answers: Record<string, unknown> = {
        ...Object.fromEntries(CORE_FIELDS.filter(f => f.tier === "DEEP" && f.id !== "entity.human_contact").map(f => [f.id, { declined: true }])),
        artifact_name: "VKO synthetic channel", accountable_party: "Synthetic publisher", authority_basis: "Owned",
        identity_verification: "self_asserted", access: "Open to all",
        exit_notice: "Email the human; effective on receipt; past receipts stay valid.", counterparty_exit_path: "Email the human to cancel.",
        "terms.counterparty_class": "Individual", "terms.equality": "Identical for all parties",
        "change.notice_method": "Email to all parties", escalation_contact: "operator@example.org",
        "terms.reference_uri": "https://publisher.example.org/terms", "terms.version": "publisher-v3",
      };
      const launch = { handoff_id: handoff, return_destination: `https://prime.example.org/api/vex/worksheet/handoffs/${handoff}/return`,
        aud: "512-handshake" as const, iat, exp: iat + 1800, jti: randomUUID(), declaration_complete: true, answers,
        consent: { consent_given: true as const, consent_text: "I consent.", consented_at: new Date().toISOString(),
          consented_by: "Synthetic publisher", onboarding_non_coercive: true } };
      await pool.query(`INSERT INTO handshake_deliveries (id,handoff_id,launch_jti,access_hash,state,metadata)
        VALUES ($1,$2,$3,$4,'generating',$5)`, [id, handoff, launch.jti, sha(randomUUID()), { launch }]);
      await bindHeadlessly(id, launch as never, prepareHeadless(launch as never), async () => "Publisher terms v3.\n");
      const row = (await pool.query("SELECT * FROM handshake_deliveries WHERE id=$1", [id])).rows[0];
      assert.equal(row.state, "awaiting_delivery_command");
      assert.deepEqual(row.metadata.artifacts.map((a: Artifact) => a.kind), ["pdf", "json", "vko"]);
      const manifest = JSON.parse(row.metadata.body).manifest;
      const [pdf, json, vko] = row.metadata.artifacts as Artifact[];
      assert.equal(manifest.vko_sha256, vko.sha256);
      const composed = JSON.parse(objects.get(vko.objectPath)!.toString("utf8"));
      assert.equal(composed.x_512_vko.issued_artifacts.pdf.sha256, pdf.sha256);
      assert.equal(composed.x_512_vko.issued_artifacts.json.sha256, json.sha256);
    });

    await t.test("headless bind with a sensitive identifier the kernel did not retain: refused by name under 0.5, no artifacts", async () => {
      const handoff = randomUUID(), iat = Math.floor(Date.now() / 1000), id = randomUUID(); ids.push(id);
      const answers: Record<string, unknown> = {
        ...Object.fromEntries(CORE_FIELDS.filter(f => f.tier === "DEEP" && f.id !== "entity.human_contact").map(f => [f.id, { declined: true }])),
        artifact_name: "VKO synthetic channel", accountable_party: "Synthetic publisher", authority_basis: "Owned",
        identity_verification: "self_asserted", access: "Open to all",
        exit_notice: "Email the human; effective on receipt; past receipts stay valid.", counterparty_exit_path: "Email the human to cancel.",
        "terms.counterparty_class": "Individual", "terms.equality": "Identical for all parties",
        "change.notice_method": "Email to all parties", escalation_contact: "operator@example.org",
        "entity.registration_number": { identifier: "PRIVATE-SYNTHETIC-ID", verification: "verified", evidence_ref: "publisher:registry-check" },
        "terms.reference_uri": "https://publisher.example.org/terms", "terms.version": "publisher-v3",
      };
      const launch = { handoff_id: handoff, return_destination: `https://prime.example.org/api/vex/worksheet/handoffs/${handoff}/return`,
        aud: "512-handshake" as const, iat, exp: iat + 1800, jti: randomUUID(), declaration_complete: true, answers,
        consent: { consent_given: true as const, consent_text: "I consent.", consented_at: new Date().toISOString(),
          consented_by: "Synthetic publisher", onboarding_non_coercive: true } };
      await pool.query(`INSERT INTO handshake_deliveries (id,handoff_id,launch_jti,access_hash,state,metadata)
        VALUES ($1,$2,$3,$4,'generating',$5)`, [id, handoff, launch.jti, sha(randomUUID()), { launch }]);
      await assert.rejects(bindHeadlessly(id, launch as never, prepareHeadless(launch as never), async () => "Publisher terms v3.\n"),
        (e: any) => e.status === 422 && e.code === "AGREEMENT_IDENTIFIER_VALUE_NOT_RETAINED");
      const row = (await pool.query("SELECT * FROM handshake_deliveries WHERE id=$1", [id])).rows[0];
      assert.equal(row.metadata.artifacts, undefined);
    });

    await t.test("handoff 826204a4: supplementary VKO composed from the filed record, outside the 24-hour window", async () => {
      const f = await fixture(), id = randomUUID(); ids.push(id);
      const filed = (kind: "pdf" | "json") => ({ kind, artifact_id: randomUUID(), ...FILED[kind],
        content_type: kind === "pdf" ? "application/pdf" : "application/json", objectPath: `/test-bucket/filed/${kind}` });
      const artifacts = [filed("pdf"), filed("json")];
      const body = JSON.stringify({ protocol: "vex-handshake-return/1", manifest: { pdf_sha256: FILED.pdf.sha256, pdf_bytes: FILED.pdf.bytes,
        json_sha256: FILED.json.sha256, json_bytes: FILED.json.bytes } });
      const metadata = { launch: { handoff_id: f.record.attestations.onboarding.evidence_ref }, body, artifacts,
        boundAt: f.record.bound_at, headless: true, deliveryCommand: { jti: "j", accepted_at: f.record.bound_at },
        snapshot: { record: f.record, history: [], terms: { door: "generated", text: f.termsText }, agreement_context: f.context } };
      await pool.query(`INSERT INTO handshake_deliveries (id,handoff_id,record_hash,access_hash,state,metadata)
        VALUES ($1,$2,$3,$4,'filed',$5)`, [id, `test-${randomUUID()}`, f.record.record_hash, sha(randomUUID()), metadata]);
      const before = (await pool.query("SELECT * FROM handshake_deliveries WHERE id=$1", [id])).rows[0];
      assert.ok(Date.now() - Date.parse(before.metadata.boundAt) >= 86400000, "fixture bind is outside the original window");
      const supplement = await fileSupplementaryVko(before);
      const again = await fileSupplementaryVko((await pool.query("SELECT * FROM handshake_deliveries WHERE id=$1", [id])).rows[0]);
      assert.deepEqual(again, supplement, "stored once");
      const after = (await pool.query("SELECT * FROM handshake_deliveries WHERE id=$1", [id])).rows[0];
      assert.equal(after.state, "filed"); assert.deepEqual(after.metadata.artifacts, before.metadata.artifacts);
      assert.equal(after.metadata.body, before.metadata.body);
      assert.equal(supplement.delivery, "supplementary"); assert.equal(supplement.supplements_delivery_id, id);
      const vko = JSON.parse(objects.get(supplement.objectPath)!.toString("utf8"));
      assert.equal(vko.x_512_vko.issued_artifacts.pdf.sha256, "fb59322775834023af49adf4f869e4cd134ce4b3ddd4330e86549f8c954bab2e");
      assert.equal(vko.x_512_vko.issued_artifacts.json.sha256, "9d471b12856bb2aaa8b81e4922a7c6d2ce3da486060929ba2a620c57f9d50495");
      assert.equal(vko.x_512_vko.receipt.declaration_hash, "842d0cfebccd7a7fe180d10715291976598386d9406c113a3f7889fb53fd8929");
      assert.equal(recomputeVkoContentHash(vko), supplement.content_hash);
      // Same bytes as composing the fixture directly: the held (jsonb-reordered) record composes identically.
      assert.equal(supplement.sha256, (await composeAgreementVko(await input())).sha256);
      console.info("VKO_SUPPLEMENT_826204a4", JSON.stringify({ vko_sha256: supplement.sha256, vko_bytes: supplement.bytes,
        content_hash: supplement.content_hash, pdf_sha256: vko.x_512_vko.issued_artifacts.pdf.sha256,
        json_sha256: vko.x_512_vko.issued_artifacts.json.sha256 }));
      await pool.query("UPDATE handshake_deliveries SET state='awaiting_delivery_command', metadata=metadata - 'supplements' WHERE id=$1", [id]);
      await assert.rejects(fileSupplementaryVko((await pool.query("SELECT * FROM handshake_deliveries WHERE id=$1", [id])).rows[0]),
        /only issued against a filed VEX handoff/);
    });
  } finally {
    storage.restore();
    await pool.query("DELETE FROM handshake_deliveries WHERE id=ANY($1::text[])", [ids]);
    await pool.end();
  }
});

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { canonicalJson, validateBindRecord, verifyBindRecordHash, type BindRecord, type BindField } from "@workspace/kernel-512";
import { generateOfRecordDocuments, type AgreementSnapshot } from "./agreement-template-registry";
import { AGREEMENT_SECTIONS, IDENTIFIER_IDS, METRIC_UNITS, RECEIPT_LABELS, TEMPLATE_VERSION } from "./agreement-template-fields";

/**
 * VKO composer — the third rendering of the one binding record, for agents.
 *
 * COMPOSED deterministically from the binding record on template 0.3's fixed field map.
 * It never reads, converts or extracts from the PDF or the JSON; it only carries their
 * issued SHA-256 values. Same record + same exact terms + same issued hashes + same
 * COMPOSER_VERSION → byte-identical VKO. No clock, network, model or randomness.
 *
 * Content hash rule (recomputable by any holder with the VKO and the Schema PRIME core):
 *   remove the top-level "content_hash" member, serialise with the 512 kernel canonical JSON
 *   (object keys sorted by UTF-16 code unit, no insignificant whitespace), SHA-256 the UTF-8 bytes.
 */
export const COMPOSER_NAME = "512-handshake-vko-composer";
export const COMPOSER_VERSION = "1.0.0";
export const SCHEMA_PRIME_PIN = "c4ca5e7f02efa782f28ff3baf6c83aae2dfa91efe7039ea5ea15b8932a7e8c4d";
export const CONTENT_HASH_RULE =
  "sha256 over UTF-8 of canonical JSON (keys sorted by UTF-16 code unit, no whitespace) of this object with the top-level content_hash member removed";

export type IssuedArtifact = { sha256: string; bytes: number };
export type VkoInput = {
  record: BindRecord; termsText: string;
  issued: { pdf: IssuedArtifact; json: IssuedArtifact };
};
export class VkoCompositionError extends Error {
  constructor(public code: string, message: string) { super(`${code}: ${message}`); }
}
const fail = (code: string, message: string): never => { throw new VkoCompositionError(code, message); };
const sha256 = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const HEX64 = /^[a-f0-9]{64}$/;
const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

type Item = { id: string; label: string; field: BindField | undefined; statement: string };
function statementFor(field: BindField | undefined, id: string, label: string): string {
  if (!field || field.state === "declared_null") return `${label}: Not stated.`;
  if (field.state !== "declared_value") return fail("VKO_FIELD_STATE_INVALID", id);
  const value = field.value as unknown;
  if (METRIC_UNITS[id]) {
    const v = value as { value?: unknown; as_of_date?: unknown } | null;
    if (!v || typeof v !== "object" || typeof v.value !== "number" || !Number.isFinite(v.value) || typeof v.as_of_date !== "string")
      return fail("VKO_METRIC_INVALID", id);
    return `${label}: ${v.value} ${METRIC_UNITS[id]} (as of ${v.as_of_date}).`;
  }
  if (IDENTIFIER_IDS.has(id)) {
    const v = value as { verification_class?: unknown; evidence_ref?: unknown; identifier?: unknown } | null;
    if (!v || typeof v !== "object") return fail("VKO_IDENTIFIER_INVALID", id);
    const cls = v.verification_class;
    if (cls !== "self_asserted" && cls !== "verifiable" && cls !== "verified") return fail("VKO_IDENTIFIER_INVALID", id);
    if (cls !== "self_asserted" && (typeof v.evidence_ref !== "string" || !v.evidence_ref.trim()))
      return fail("VKO_IDENTIFIER_INVALID", `${id}.evidence_ref`);
    const basis = cls === "self_asserted" ? "self-asserted"
      : cls === "verifiable" ? `checkable at ${v.evidence_ref}` : `verified against ${v.evidence_ref}`;
    // The kernel may deliberately not retain an identifier value. Never reconstruct one.
    return typeof v.identifier === "string" && v.identifier
      ? `${label}: ${v.identifier} — ${basis}.`
      : `${label}: declared — ${basis}; the value is not retained in the binding record.`;
  }
  if (typeof value !== "string") return fail("VKO_FIELD_VALUE_INVALID", id);
  return `${label}: ${value}`;
}

type Passage = { id: string; section_id: string; order: number; passage_type: "prose" | "quotation"; text: string; char_start: number; char_end: number };
type Section = { id: string; order: number; heading: string; level: 1; section_type: "body"; char_start: number; char_end: number; char_count: number };

/** Pure composition. Validation of the record and terms happens first; nothing is written. */
export async function composeAgreementVko(input: VkoInput, schemaPath = defaultSchemaPath()) {
  const { record, termsText, issued } = input;
  if (!(await validateBindRecord(record)).ok || !(await verifyBindRecordHash(record)))
    fail("VKO_RECORD_INVALID", "Binding record failed kernel validation or hash verification.");
  const terms_hash = record.attestations.onboarding.terms_hash;
  if (sha256(Buffer.from(termsText, "utf8")) !== terms_hash)
    fail("VKO_TERMS_HASH_MISMATCH", "Exact terms do not match the record.");
  for (const kind of ["pdf", "json"] as const) {
    const a = issued?.[kind];
    if (!a || !HEX64.test(a.sha256) || !Number.isInteger(a.bytes) || a.bytes <= 0)
      fail("VKO_ISSUED_HASH_MISSING", `${kind} as issued`);
  }
  const fields = new Map(record.fields.map(f => [f.id, f]));
  if (fields.size !== record.fields.length) fail("VKO_DUPLICATE_FIELD", "Duplicate record field.");

  // Normalised text: every passage text in order, joined by "\n". Offsets count Unicode code points.
  const sections: Section[] = [], passages: Passage[] = [], claims: object[] = [], evidence: object[] = [];
  const parts: string[] = [];
  let cursor = 0;
  const addSection = (key: string, heading: string, texts: Array<{ key: string; text: string; type?: "prose" | "quotation"; item?: Item }>) => {
    const section_id = `sec_${key}`, start = cursor;
    texts.forEach(({ key: pkey, text, type, item }, order) => {
      if (parts.length) cursor += 1;
      const char_start = cursor, char_end = cursor + [...text].length;
      parts.push(text); cursor = char_end;
      const passage_id = `psg_${pkey}`;
      passages.push({ id: passage_id, section_id, order, passage_type: type ?? "prose", text, char_start, char_end });
      if (!item) return;
      const fkey = slug(item.id), span = { section_id, passage_id, char_start, char_end };
      const state = item.field?.state ?? "absent";
      evidence.push({ id: `evd_${fkey}`, kind: "data_point", excerpt: [...text].slice(0, 600).join(""), spans: [span],
        strength: "decisive", extracted_by: { name: COMPOSER_NAME, version: COMPOSER_VERSION },
        x_record_field: item.id, x_record_hash: record.record_hash });
      claims.push({ id: `clm_${fkey}`, statement: item.statement, claim_type: "other",
        source_status: "author_asserted", external_support: "none", polarity: "asserted",
        section_ref: section_id, passage_refs: [passage_id], spans: [span], evidence_refs: [`evd_${fkey}`],
        extracted_by: { name: COMPOSER_NAME, version: COMPOSER_VERSION },
        x_claim_basis: "Agreed item of the bound declaration, composed from the binding record field of the same id. Not an extraction.",
        x_field_id: item.id, x_field_label: item.label, x_field_state: state,
        x_value_canonical: state === "declared_value" ? canonicalJson(item.field!.value) : null });
    });
    sections.push({ id: section_id, order: sections.length, heading, level: 1, section_type: "body",
      char_start: start + (sections.length ? 1 : 0), char_end: cursor, char_count: cursor - start - (sections.length ? 1 : 0) });
  };

  const plain = (id: string) => {
    const f = fields.get(id);
    return f?.state === "declared_value" && typeof f.value === "string" ? f.value : "Not stated.";
  };
  addSection("agreement", "512 AGREEMENT", [
    { key: "status", text: "Unwitnessed declaration. Not a countersigned agreement." },
    { key: "versions", text: `Template version ${TEMPLATE_VERSION} — Kernel version ${record.kernel_version}` },
    { key: "fingerprint", text: `Declaration fingerprint: ${record.record_hash}` },
  ]);
  const mapped = new Set<string>();
  for (const section of AGREEMENT_SECTIONS) {
    const texts: Array<{ key: string; text: string; item?: Item }> = [];
    const sectionKey = slug(section.heading);
    for (const [id, label] of section.fields) {
      mapped.add(id);
      const item = { id, label, field: fields.get(id), statement: statementFor(fields.get(id), id, label) };
      texts.push({ key: `${sectionKey}_${slug(id)}`, text: item.statement, item });
    }
    if (section.heading === "4 TERMS") {
      for (const [id, label] of [["terms.version", "Terms version"], ["terms.reference_uri", "Terms address"]] as const) {
        mapped.add(id);
        const item = { id, label, field: fields.get(id), statement: statementFor(fields.get(id), id, label) };
        texts.push({ key: `${sectionKey}_${slug(id)}`, text: item.statement, item });
      }
      texts.push({ key: `${sectionKey}_terms_hash`, text: `Terms hash: ${terms_hash}` });
    }
    if ("attestation" in section) {
      const statement = (record.attestations.fixed as Record<string, unknown>)[section.attestation];
      if (typeof statement !== "string" || !statement) fail("VKO_ATTESTATION_MISSING", section.attestation);
      texts.push({ key: `${sectionKey}_attestation_${section.attestation}`, text: statement as string });
    }
    addSection(sectionKey, section.heading, texts);
  }
  const onboarding = record.attestations.onboarding;
  addSection("7_binding", "7 BINDING", [
    { key: "7_binding_consent", text: `Explicit consent bound: ${onboarding.consent === true ? "yes" : "no"}. Consented at: ${onboarding.consented_at}.` },
    { key: "7_binding_bound_at", text: `Bound at: ${record.bound_at}` },
    { key: "7_binding_closing", text: "What is not stated here is not promised." },
  ]);
  addSection("terms_exact", "TERMS — EXACT TEXT", [{ key: "terms_exact", text: termsText, type: "quotation" }]);
  const receipt = {
    declaration_hash: record.record_hash, terms_hash, bound_at: record.bound_at,
    worksheet_ref: record.worksheet_checksum, kernel_checksum: record.kernel_checksum,
    pinned_kernel_version: record.kernel_version,
  };
  addSection("return_receipt", "RETURN RECEIPT", RECEIPT_LABELS.map(([key, label]) =>
    ({ key: `receipt_${key}`, text: `${label}: ${receipt[key]}` })));
  addSection("issued_documents", "ISSUED DOCUMENTS", [
    { key: "issued_pdf", text: `Agreement PDF as issued: sha256 ${issued.pdf.sha256}, ${issued.pdf.bytes} bytes.` },
    { key: "issued_json", text: `Agreement JSON as issued: sha256 ${issued.json.sha256}, ${issued.json.bytes} bytes.` },
  ]);

  const normalized = parts.join("\n");
  const normalized_hash = `sha256:${sha256(normalized)}`;
  const provenance = {
    method: "COMPOSED", composed_by: "512-Handshake", composed_from: "binding record",
    composer: COMPOSER_NAME, composer_version: COMPOSER_VERSION, template_version: TEMPLATE_VERSION,
    statement: `COMPOSED by the 512-Handshake from the binding record (composer ${COMPOSER_NAME} ${COMPOSER_VERSION}, template ${TEMPLATE_VERSION} field map). Not a conversion of the PDF and not an extraction from any document.`,
  };
  const body: Record<string, unknown> = {
    id: `doc_vko_${record.record_hash}`, schema_version: "5.1.0", schema_hash: `sha256:${SCHEMA_PRIME_PIN}`,
    status: "active", title: "512 Agreement — VKO for agents",
    source: { type: "api", origin: "512-Handshake binding record (composed, not converted)", media_type: "application/json" },
    created_at: record.bound_at, normalized_hash,
    sections, passages, claims, evidence,
    model_card: [{ pass_id: "vko_composer", pass_index: 0, role: "generator",
      model_id: `deterministic/${COMPOSER_NAME}`, provider: "512 Handshake — no AI model invoked",
      model_version: COMPOSER_VERSION, schema_version_bound: "5.1.0", inputs: [{ hash: normalized_hash }],
      eval_status: "passed" }],
    x_512_vko: {
      provenance, receipt,
      issued_artifacts: {
        pdf: { sha256: issued.pdf.sha256, bytes: issued.pdf.bytes, media_type: "application/pdf" },
        json: { sha256: issued.json.sha256, bytes: issued.json.bytes, media_type: "application/json" },
      },
      content_hash_rule: CONTENT_HASH_RULE,
      normalized_text_rule: "passage texts in array order joined by a single LF; char offsets count Unicode code points",
      created_at_rule: "created_at is the binding record's bound_at; composition reads no clock",
      unmapped_record_fields: record.fields.map(f => f.id).filter(id => !mapped.has(id)).sort(),
      witnessing: "Unwitnessed — not countersigned",
    },
  };
  const content_hash = `sha256:${sha256(canonicalJson(body))}`;
  // Place content_hash after id-level metadata; key order is fixed by construction, not by input.
  const vko = { id: body.id, schema_version: body.schema_version, schema_hash: body.schema_hash, content_hash,
    ...Object.fromEntries(Object.entries(body).filter(([k]) => !["id", "schema_version", "schema_hash"].includes(k))) };

  const schemaBytes = await readFile(schemaPath);
  if (sha256(schemaBytes) !== SCHEMA_PRIME_PIN) fail("VKO_SCHEMA_PIN_MISMATCH", "STOP — Schema PRIME core pin mismatch.");
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  if (!ajv.validate(JSON.parse(schemaBytes.toString("utf8")), vko))
    fail("VKO_SCHEMA_INVALID", `Schema PRIME validation failed: ${ajv.errorsText()}`);
  const bytes = Buffer.from(JSON.stringify(vko, null, 2) + "\n");
  return { vko, bytes, sha256: sha256(bytes), content_hash };
}

/** Holder-side check: recompute content_hash from the VKO alone. */
export function recomputeVkoContentHash(vko: Record<string, unknown>) {
  const { content_hash: _, ...rest } = vko;
  return `sha256:${sha256(canonicalJson(rest))}`;
}

const bundled = import.meta.url.endsWith("/index.mjs");
function defaultSchemaPath() {
  return bundled ? fileURLToPath(new URL("./assets/core.v5.json", import.meta.url))
    : fileURLToPath(new URL("../../../handshake/public/schema-prime/core.v5.json", import.meta.url));
}

/** At bind: the of-record PDF and JSON, then the VKO composed from the same record carrying their hashes. */
export async function generateBindArtifacts(snapshot: AgreementSnapshot) {
  const documents = await generateOfRecordDocuments(snapshot);
  const vko = await composeAgreementVko({ record: snapshot.record, termsText: documents.terms, issued: {
    pdf: { sha256: sha256(documents.pdf), bytes: documents.pdf.length },
    json: { sha256: sha256(documents.json), bytes: documents.json.length },
  } });
  return { ...documents, vko: vko.bytes };
}

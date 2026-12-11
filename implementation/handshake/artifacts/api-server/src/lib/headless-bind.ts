import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { z } from "zod";
import {
  CORE_FIELDS, DEFAULT_PROFILE_ID, DEFAULT_PROFILE_VERSION, computeKernelProfileChecksum, compileBindRecord,
  verifyKernelIntegrity, validateBindRecord, verifyBindRecordHash, runKernelChecks, type DraftField,
} from "@workspace/kernel-512";
import { digest, DeliveryError, type Launch } from "./handoff-auth";
import { validateCarriedAnswers } from "./carried-answers";
import { serviceIdentity } from "./service-identity";
import { storeGeneratedTerms, storeArtifact } from "./agreement-storage";
import { retrieveTerms } from "./agreement-documents";
import { type AgreementSnapshot } from "./agreement-template-registry";
import { generateBindArtifacts } from "./agreement-vko";
import { AgreementCanonError } from "./agreement-canon";
import { validateOfficialDetails } from "./official-details";
import { validateCapacities } from "./standing-capacities";
import { returnBody } from "./return-delivery";

async function fetchOwnTerms(uri: string): Promise<Buffer> {
  const response = await fetch(uri, { redirect: "manual", signal: AbortSignal.timeout(20000),
    headers: { Accept: "text/plain", "Accept-Encoding": "identity" } });
  if (response.status !== 200 || !response.body
    || response.headers.get("content-type")?.split(";")[0] !== "text/plain")
    throw new Error("Public terms did not return plain text with HTTP 200.");
  const reader = response.body.getReader(), chunks: Buffer[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 200000) throw new Error("Public terms exceed the byte limit.");
      chunks.push(Buffer.from(value));
    }
  } finally { await reader.cancel(); }
  return Buffer.concat(chunks);
}
const consentSchema = z.object({
  consent_given: z.literal(true), consent_text: z.string().trim().min(1).max(12000),
  consented_at: z.string().datetime({ offset: true }), consented_by: z.string().trim().min(1).max(420),
  onboarding_non_coercive: z.boolean(),
}).strict();
export function prepareHeadless(launch: Launch) {
  const parsed = consentSchema.safeParse(launch.consent);
  if (!parsed.success) throw new DeliveryError(422, "Headless consent is missing or invalid: consent_given must be true, with consent_text, consented_at, consented_by and onboarding_non_coercive.", "HANDSHAKE_CONSENT_INVALID");
  if (Date.parse(parsed.data.consented_at) > Date.now() + 30000)
    throw new DeliveryError(422, "Headless consent.consented_at is in the future.", "HANDSHAKE_CONSENT_INVALID");
  const answers = launch.answers ?? {};
  if (Object.hasOwn(answers, "terms.hash")) throw new DeliveryError(422, "terms.hash must not be sent; the service computes it.", "HANDSHAKE_DECLARATION_INCOMPLETE");
  const hosted = Object.hasOwn(answers, "terms.reference_uri") || Object.hasOwn(answers, "terms.version");
  if (hosted && (!Object.hasOwn(answers, "terms.reference_uri") || !Object.hasOwn(answers, "terms.version")))
    throw new DeliveryError(422, "Hosted terms require both terms.reference_uri and terms.version.", "HANDSHAKE_DECLARATION_INCOMPLETE");
  const fields = validateCarriedAnswers(answers, true);
  const missing = CORE_FIELDS.filter(f => !Object.hasOwn(answers, f.id)
    && !(["terms.hash", "entity.human_contact"].includes(f.id) || !hosted && ["terms.reference_uri", "terms.version"].includes(f.id)));
  if (missing.length) throw new DeliveryError(422, `Incomplete declaration: ${missing.map(f => `${f.id} (${f.tier === "DEEP" ? "value or explicit decline required" : "CORE value required"})`).join(", ")}.`, "HANDSHAKE_DECLARATION_INCOMPLETE");
  return { consent: parsed.data, fields, hosted };
}

/** One server-owned bind. No browser consent is manufactured and no return is sent here. */
export async function bindHeadlessly(id: string, launch: Launch, prepared: ReturnType<typeof prepareHeadless>,
  hostedTermsLoader = retrieveTerms) {
  const integrity = await verifyKernelIntegrity();
  if (!integrity.ok) throw new DeliveryError(503, "The 512 service's kernel copy failed its integrity check; nothing was bound.", "HANDSHAKE_KERNEL_INTEGRITY");
  const now = new Date().toISOString(), fields: DraftField[] = [...prepared.fields];
  if (!fields.some(f => f.id === "entity.human_contact"))
    fields.push({ id: "entity.human_contact", state: "declared_value",
      value: fields.find(f => f.id === "escalation_contact")!.value });
  const textValue = (name: string) => String(fields.find(f => f.id === name)?.value ?? "");
  let text: string, uri: string, version: string;
  let retrieval: { uri: string; sha256: string; fetched_at: string; verified: true };
  if (prepared.hosted) {
    uri = textValue("terms.reference_uri"); version = textValue("terms.version");
    try { text = await hostedTermsLoader(uri); }
    catch { throw new DeliveryError(422, "BLOCKED — Door 2 terms unavailable; no headless bind.", "HANDSHAKE_TERMS_UNAVAILABLE"); }
    if (!text) throw new DeliveryError(422, "BLOCKED — Door 2 terms are empty.", "HANDSHAKE_TERMS_UNAVAILABLE");
  } else {
    const identity = serviceIdentity();
    if (identity.base_url_state !== "configured" || !identity.base_url)
      throw new DeliveryError(503, "The 512 service has no valid HTTPS public address configured (HANDSHAKE_PUBLIC_BASE_URL), so it cannot publish generated terms; nothing was bound.", "HANDSHAKE_PUBLIC_BASE_URL_NOT_CONFIGURED");
    version = "v1.0";
    text = [
      `MY TERMS — ${textValue("artifact_name")}`,
      `Version ${version} — written from my own answers, ${now.slice(0, 10)}`, "",
      `Who is accountable: ${textValue("accountable_party")}. Authority basis: ${textValue("authority_basis")}.`,
      `What I offer: ${textValue("artifact_name")}.`, `Who may take part: ${textValue("access")}.`,
      `How a party leaves: ${textValue("exit_notice")}`,
      `How changes are announced: ${textValue("change.notice_method")}. Nothing changes silently.`,
      `Which human answers: ${textValue("accountable_party")}, ${textValue("escalation_contact")}`,
      "What is not stated here is not promised.",
    ].join("\n");
    const termsId = randomUUID();
    const stored = await storeGeneratedTerms(termsId, Buffer.from(text, "utf8"));
    uri = `${identity.base_url}/api/handshake/terms/${termsId}`;
    // Commit the public reference before self-fetching; uncommitted metadata is not a retrieval attestation.
    await pool.query(`UPDATE handshake_deliveries SET metadata=metadata || $2::jsonb WHERE id=$1`,
      [id, JSON.stringify({ generatedTerms: stored })]);
    let fetched: Buffer;
    try { fetched = await fetchOwnTerms(uri); }
    catch { throw new DeliveryError(422, "BLOCKED — generated terms public HTTP(S) retrieval failed; no headless bind.", "HANDSHAKE_TERMS_UNAVAILABLE"); }
    if (digest(fetched) !== stored.sha256)
      throw new DeliveryError(422, "BLOCKED — generated terms public retrieval hash mismatch; no headless bind.", "HANDSHAKE_TERMS_UNAVAILABLE");
    fields.push({ id: "terms.reference_uri", state: "declared_value", value: uri },
      { id: "terms.version", state: "declared_value", value: version });
  }
  const termsHash = digest(Buffer.from(text, "utf8"));
  retrieval = { uri, sha256: termsHash, fetched_at: new Date().toISOString(), verified: true };
  fields.push({ id: "terms.hash", state: "declared_value", value: termsHash, verification_class: "self_asserted" });
  let record;
  try {
    record = await compileBindRecord({
      profile_id: DEFAULT_PROFILE_ID, profile_version: DEFAULT_PROFILE_VERSION,
      profile_checksum: await computeKernelProfileChecksum(DEFAULT_PROFILE_ID),
      field_definitions: [...CORE_FIELDS], fields, bound_at: now, prior_record_hash: null,
      onboarding: { consent: prepared.consent.consent_given, consented_at: prepared.consent.consented_at,
        screen_version: "00/1", evidence_ref: launch.handoff_id, terms_hash: termsHash,
        terms_retrievable_attested: retrieval.verified, terms_evidence_ref: uri },
      change_notice_reference: "",
    });
  } catch (error) {
    throw new DeliveryError(422, `Kernel bind refused: ${error instanceof Error ? error.message : "invalid declaration"}`, "HANDSHAKE_KERNEL_REFUSED");
  }
  const valid = await validateBindRecord(record);
  if (!valid.ok) throw new DeliveryError(422, `Kernel record validation refused: ${valid.errors.join("; ")}`, "HANDSHAKE_KERNEL_REFUSED");
  const checks = await runKernelChecks(record, {
    prior_record_hash: null, published_terms_hash: termsHash, terms_changed: false, worksheet_changed: false,
    prior_record_withdrawn: false, withdrawal_path_operative: true,
    onboarding_was_non_coercive: prepared.consent.onboarding_non_coercive,
    record_hash_valid: await verifyBindRecordHash(record), receipt_chain_valid: true, failure_events: [],
    withdrawal_evidence_refs: [launch.handoff_id], chain_evidence_refs: [launch.handoff_id],
  }, { event_name: "headless-bind", ran_at: now });
  if (!checks.attestation || !checks.check_receipt) {
    const receipt = checks.check_receipt?.results;
    throw new DeliveryError(422, `Kernel bind checks refused: ${receipt
      ? Object.entries(receipt).filter(([, pass]) => !pass).map(([name]) => name).join(", ")
      : JSON.stringify(checks)}.`, "HANDSHAKE_KERNEL_REFUSED");
  }
  const official = validateOfficialDetails(launch.official_details);
  const capacities = validateCapacities(launch.capacities);
  const snapshot: AgreementSnapshot = {
    record, history: [], terms: { door: prepared.hosted ? "existing" : "generated", text },
    agreement_context: {
      witnessing: "unwitnessed", consent: launch.consent as typeof prepared.consent,
      ...(launch.channel_name === undefined ? {} : { channel_name: launch.channel_name }),
      ...(launch.account_name === undefined ? {} : { account_name: launch.account_name }),
    },
    // Filed with the declaration record, beside it, never inside it: the kernel record is unchanged.
    ...(official ? { official_details: official } : {}),
    // Standing capacities declared at bind (absent when none: nothing is assumed or back-filled).
    ...(capacities ? { capacities } : {}),
  };
  await pool.query(`UPDATE handshake_deliveries SET record_hash=$2,metadata=metadata || $3::jsonb WHERE id=$1`,
    [id, record.record_hash, JSON.stringify({ boundAt: record.bound_at, headless: true,
      snapshot, consent: launch.consent, retrieval, checks: checks.check_receipt, sealedDeclaration: record.canonical_payload })]);
  try {
    // Three renderings of the one record, generated once and held together: PDF, JSON, VKO.
    const docs = await generateBindArtifacts(snapshot);
    const artifacts = [await storeArtifact("pdf", docs.pdf), await storeArtifact("json", docs.json),
      await storeArtifact("vko", docs.vko)];
    const body = returnBody(id, launch.handoff_id, docs.receipt, artifacts);
    await pool.query(`UPDATE handshake_deliveries SET state='awaiting_delivery_command',
      metadata=metadata || $2::jsonb WHERE id=$1`, [id, JSON.stringify({
      artifacts, body, attempts: 0, message: "Documents stored; awaiting delivery command from PRIME. Not filed in VEX.",
    })]);
  } catch (error) {
    await pool.query(`UPDATE handshake_deliveries SET state='blocked',metadata=metadata || $2::jsonb WHERE id=$1`,
      [id, JSON.stringify({ message: "Headless agreement generation/storage failed; bound snapshot preserved. Not filed in VEX." })]);
    // A template refusal is spoken by its own name (e.g. AGREEMENT_IDENTIFIER_VALUE_NOT_RETAINED); never papered over.
    if (error instanceof AgreementCanonError) throw new DeliveryError(422, error.message, error.code);
    throw new DeliveryError(422, error instanceof DeliveryError ? error.message : "Headless agreement generation/storage failed; bound snapshot preserved. Not filed in VEX.",
      error instanceof DeliveryError && error.code ? error.code : "HANDSHAKE_DOCUMENTS_FAILED");
  }
}

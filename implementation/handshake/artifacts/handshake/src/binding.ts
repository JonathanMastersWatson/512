import {
  CORE_FIELDS, DEFAULT_PROFILE_ID, DEFAULT_PROFILE_VERSION, KERNEL_IDENTITY_HASH, canonicalJson,
  compileBindRecord, computeKernelProfileChecksum, runKernelChecks,
  verifyBindRecordHash, verifyKernelIntegrity, validateBindRecord, type DraftField,
  sha256Hex,
} from "@workspace/kernel-512";
import { answerFor, bindingIssues, depthLabel, isSweepConfirmed, type Draft, type BoundDeclaration } from "./declaration";
import { MIRRORED_CONTACT } from "./field-menu";

/**
 * The one kernel hash of record (00_PROOFS/512_KERNEL_PADDED_SHA256.md):
 * the only hash that identifies the kernel. checkIntegrity pins the
 * kernel's identity hash to this value; the kernel's build fingerprint
 * is verified inside verifyKernelIntegrity and never surfaces here.
 */
export const EXPECTED_CHECKSUM = "7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5";
export async function checkIntegrity(): Promise<{ ok: boolean; computed: string }> {
  const result = await verifyKernelIntegrity();
  return { ok: result.ok && KERNEL_IDENTITY_HASH === EXPECTED_CHECKSUM, computed: result.computed };
}
export async function bindDeclaration(d: Draft, history: BoundDeclaration[]): Promise<BoundDeclaration> {
  const integrity = await checkIntegrity();
  if (!integrity.ok) throw new Error(`STOP — kernel checksum differs: ${integrity.computed}`);
  const issues = bindingIssues(d);
  if (issues.length) throw new Error(issues.join("\n"));
  if (d.terms.door === "generated" && (
    await sha256Hex(d.terms.text) !== d.answers["terms.hash"].value ||
    d.answers["terms.version"].value !== d.terms.version
  )) throw new Error("Generated terms fingerprint or version differs from the confirmed text.");
  if (!isSweepConfirmed(d)) throw new Error("The declined optional details need adoption through the final consent.");
  if (!d.priorHash && history.length > 0) throw new Error("An initial declaration is already bound. Use Add detail to this declaration to grow the latest version.");
  const prior = d.priorHash ? history.find(b => b.record.record_hash === d.priorHash) : null;
  if (d.priorHash && !prior) throw new Error("The previous version is not available for verification.");
  if (d.version !== (prior ? prior.version + 1 : 1)) throw new Error("Draft version does not follow its previous record.");
  if (prior && !(await verifyDeclaration(prior, history)).ok) throw new Error("The previous record does not verify.");
  if (prior && history.some(b => b.record.prior_record_hash === prior.record.record_hash)) throw new Error("This record has already been superseded; grow the latest version.");
  const sweepSet = new Set(d.sweep!.ids);
  const fields: DraftField[] = CORE_FIELDS.map(def => {
    if (sweepSet.has(def.id)) return { id: def.id, state: "declared_null", value: null };
    const answer = answerFor(d, def.id === MIRRORED_CONTACT && !d.answers[MIRRORED_CONTACT] ? "escalation_contact" : def.id);
    if (!answer) throw new Error(`No answer or explicit decline for canonical field ${def.id}.`);
    return { id: def.id, state: answer.state === "declined" ? "declared_null" : "declared_value",
      value: answer.state === "declined" ? null : answer.value,
      as_of_date: answer.asOf, verification_class: answer.verification, evidence_ref: answer.evidence };
  });
  const now = new Date().toISOString();
  const hash = d.answers["terms.hash"].value;
  const record = await compileBindRecord({
    profile_id: DEFAULT_PROFILE_ID, profile_version: DEFAULT_PROFILE_VERSION,
    profile_checksum: await computeKernelProfileChecksum(DEFAULT_PROFILE_ID),
    field_definitions: [...CORE_FIELDS], fields, bound_at: now, prior_record_hash: d.priorHash,
    onboarding: { consent: d.bindConsent, consented_at: now, screen_version: "00/1",
      evidence_ref: `local:handshake-consent:${canonicalJson({
        version: prior ? prior.version + 1 : 1, added: [...d.added].sort(),
        sweepIds: [...d.sweep!.ids], sweepConfirmedAt: d.sweep!.confirmedAt,
        boundAt: now,
      })}`, terms_hash: hash,
      terms_retrievable_attested: d.termsRetrievable,
      terms_evidence_ref: d.answers["terms.reference_uri"].value },
    change_notice_reference: prior ? `local:supersedes:${prior.record.record_hash}; ${d.answers["change.notice_method"].value}` : "",
  });
  const valid = await validateBindRecord(record);
  if (!valid.ok) throw new Error(`Kernel record validation failed: ${valid.errors.join("; ")}`);
  const previousChainValid = prior ? (await verifyDeclaration(prior, history)).ok : true;
  const checkResult = await runKernelChecks(record, {
    prior_record_hash: d.priorHash, published_terms_hash: null,
    terms_changed: !!prior && prior.record.terms_references[0]?.hash !== hash,
    worksheet_changed: !!prior, prior_record_withdrawn: false,
    withdrawal_path_operative: d.answers.exit_notice?.state === "value",
    onboarding_was_non_coercive: d.bindConsent,
    record_hash_valid: await verifyBindRecordHash(record), receipt_chain_valid: previousChainValid,
    failure_events: [], withdrawal_evidence_refs: ["local:exit-preset-attestation"],
    chain_evidence_refs: prior ? [`local:${prior.record.record_hash}`] : ["local:genesis"],
  }, { event_name: "handshake-bind", ran_at: now });
  if (!checkResult.attestation || !checkResult.check_receipt) throw new Error(`Kernel gate refused binding: ${JSON.stringify(checkResult)}`);
  return { version: prior ? prior.version + 1 : 1, added: [...d.added],
    record, payload: record.canonical_payload, depth: depthLabel(d), sweepIds: [...d.sweep!.ids],
    createdAt: now, checks: { ...checkResult.check_receipt.results }, terms: structuredClone(d.terms) };
}
export async function verifyDeclaration(b: BoundDeclaration, history: BoundDeclaration[]): Promise<{ ok: boolean; errors: string[] }> {
  const errors: string[] = [];
  const integrity = await checkIntegrity();
  if (!integrity.ok) errors.push("Kernel integrity failed.");
  const valid = await validateBindRecord(b.record);
  if (!valid.ok) errors.push(...valid.errors);
  if (!await verifyBindRecordHash(b.record)) errors.push("Record hash does not match.");
  const { record_hash: _hash, ...payload } = b.record;
  if (canonicalJson(payload) !== b.payload) errors.push("Displayed canonical payload differs from the record.");
  try {
    const ref = b.record.attestations.onboarding.evidence_ref;
    const prefix = "local:handshake-consent:";
    if (!ref.startsWith(prefix)) throw new Error("Missing local consent evidence.");
    const evidence = JSON.parse(ref.slice(prefix.length));
    if (evidence.version !== b.version || canonicalJson(evidence.added) !== canonicalJson([...b.added].sort())
      || canonicalJson(evidence.sweepIds) !== canonicalJson(b.sweepIds)
      || b.depth !== depthLabel(b)) errors.push("Declaration depth or decline-sweep metadata differs from the bound consent.");
  } catch {
    errors.push("Local explicit-consent evidence is invalid.");
  }
  const seen = new Set<string>([b.record.record_hash]);
  let cursor = b;
  while (cursor.record.prior_record_hash) {
    const hash = cursor.record.prior_record_hash;
    if (seen.has(hash)) { errors.push("Version chain is cyclic."); break; }
    seen.add(hash);
    const prior = history.find(item => item.record.record_hash === hash);
    if (!prior) { errors.push("Previous record is missing."); break; }
    if (!await verifyBindRecordHash(prior.record) || !(await validateBindRecord(prior.record)).ok) errors.push("Previous record failed verification.");
    if (cursor.version !== prior.version + 1) errors.push("Version sequence is invalid.");
    cursor = prior;
  }
  return { ok: errors.length === 0, errors };
}

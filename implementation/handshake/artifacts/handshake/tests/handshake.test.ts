import assert from "node:assert/strict";
import { CORE_FIELDS, canonicalJson } from "@workspace/kernel-512";
import {
  createDraft, setAnswer, addDetail, declineAnswer, confirmBindConsent, sweepIds,
  isSweepConfirmed, bindingIssues, growDraft, depthLabel, answerIssues, answerFor, panelComplete, type Draft,
} from "../src/declaration";
import { generateTerms, confirmTerms, editTerms, hashBytes, hashText, selectDoor } from "../src/terms";
import { bindDeclaration, verifyDeclaration } from "../src/binding";
import { FIELDS, EXIT_PRESET, CHANGE_PRESETS, addableForPanel } from "../src/field-menu";

export async function fixtureDraft(): Promise<Draft> {
  let d = createDraft();
  for (const [id, value] of Object.entries({
    artifact_name: "Machine Speed Economics channel — knowledge objects fetched by agents, one at a time, at the shown price",
    accountable_party: "Example Publisher",
    authority_basis: "Owned",
    access: "Open to all",
    exit_notice: EXIT_PRESET,
    "change.notice_method": CHANGE_PRESETS[0],
    escalation_contact: "publisher@example.org",
  })) d = setAnswer(d, id, value);
  d = await confirmTerms(generateTerms(d));
  return setAnswer(d, "terms.reference_uri", "https://example.org/terms");
}
export function consent(d: Draft): Draft {
  return confirmBindConsent(d, true);
}
export default async function runHandshakeTests() {
  let checks = 0;
  const check = (condition: unknown, description: string) => { assert.ok(condition, description); checks++; };
  check(CORE_FIELDS.length === 39 && FIELDS.length === 39, "39 canonical slots; carried human contact has its own editable home");
  check(FIELDS.filter(f => f.core).length === 10, "10 core fields");
  check(JSON.stringify(["I", "II", "III", "IV", "V", "VI"].map(p => addableForPanel(p as any).length)) === "[13,4,2,2,3,4]", "Exact add menus");
  check(sweepIds(createDraft()).length === 28 && Object.keys(createDraft().answers).length === 0, "No hidden initial answers");
  let d = await fixtureDraft();
  check(["I","II","III","IV","V","VI"].every(p => panelComplete(d, p as any)), "Core panels complete");
  check(bindingIssues(d).length === 1, "One final consent required; no separate decline step");
  await assert.rejects(() => bindDeclaration(d, []), /confirm|consent/i); checks++;
  check(sweepIds(d).length === 28, "All 28 default declines preserved in consent evidence");
  check(answerFor(d, "change.notice_period_days")?.state === "declined", "Unopened optional detail defaults to declined");
  check(!d.bindConsent && !d.sweep, "Default declines do not automatically consent or bind");
  d = consent(d);
  check(bindingIssues(d).length === 0, "Single final consent adopts answers, declines and retrievability");
  check(bindingIssues(confirmBindConsent(d, false)).length === 1, "Unchecking final consent revokes the attestations");
  const b1 = await bindDeclaration(d, []);
  await assert.rejects(() => bindDeclaration(d, [b1]), /already bound/); checks++;
  check(b1.record.fields.length === 39, "Full canonical record shape");
  check(b1.sweepIds.length === 28, "Sweep evidence exact count");
  check(b1.record.fields.filter(f => f.state === "declared_null").length === 28, "Each swept answer individually null");
  check(b1.record.fields.find(f => f.id === "entity.human_contact")?.value === d.answers.escalation_contact.value, "Moved contact transparently supplied");
  check(Object.values(b1.checks).every(Boolean), "All seven real kernel bind checks pass");
  check((await verifyDeclaration(b1, [b1])).ok, "Bound record valid");
  check(await hashText(b1.payload) === b1.record.record_hash, "Full displayed payload SHA256 recomputes");
  const { record_hash: _hash, ...payload } = b1.record;
  check(canonicalJson(payload) === b1.payload, "Full canonical payload exactly matches record");
  const stale = setAnswer(d, "accountable_party", "Updated Publisher");
  check(!isSweepConfirmed(stale) && !stale.bindConsent && !stale.terms.hash, "Answer edit resets consent/sweep/generated fingerprint");
  const added = addDetail(d, "identity_verification");
  check(!isSweepConfirmed(added) && sweepIds(added).length === 27, "List edits invalidate sweep");
  check(answerFor(added, "identity_verification")?.state === "declined" && answerIssues(added, "identity_verification").length === 0, "Opening optional detail defaults to decline, not an incomplete answer");
  const blankProvided = setAnswer(added, "identity_verification", "");
  check(answerIssues(blankProvided, "identity_verification").length > 0, "Choosing to provide a value still requires an answer");
  let growth = growDraft(b1);
  check(growth.answers.artifact_name.value === d.answers.artifact_name.value, "Core answers carried forward");
  check(!growth.sweep && !growth.bindConsent, "Growth requires new explicit confirmation");
  growth = addDetail(growth, "identity_verification");
  growth = setAnswer(growth, "identity_verification", "self_asserted");
  growth = addDetail(growth, "entity.jurisdiction");
  growth = declineAnswer(growth, "entity.jurisdiction");
  check(depthLabel(growth) === "Declaration depth: CORE + 2 added", "Added answered and declined both count");
  const b2 = await bindDeclaration(consent(growth), [b1]);
  check(b2.version === 2 && b2.record.prior_record_hash === b1.record.record_hash, "Growth v2 links v1");
  check(b2.sweepIds.length === 26 && b2.record.fields.length === 39, "Growth excludes added details from sweep");
  check((await verifyDeclaration(b1, [b1, b2])).ok && (await verifyDeclaration(b2, [b1, b2])).ok, "Both versions remain verifiable");
  await assert.rejects(() => bindDeclaration(consent(growDraft(b1)), [b1,b2]), /superseded/); checks++;
  const edited = editTerms(d, `${d.terms.text}\nAn explicit edit.`);
  check(!edited.terms.hash && edited.terms.confirmedText === null && !edited.answers["terms.hash"].value, "Terms edit clears confirmation and hash");
  const regenerated = generateTerms(d);
  check(regenerated.terms.version === "v1.1" && regenerated.terms.history[0].version === "v1.0", "Regeneration supersedes and preserves previous terms");
  const changedDoor = selectDoor(d, "existing");
  check(!changedDoor.answers["terms.hash"].value, "Door switch cannot reuse stale hash");
  const unicode = "\uFEFFcafé — exact words\r\nline two\n";
  check(await hashText(unicode) === await hashBytes(new TextEncoder().encode(unicode).buffer), "UTF8 BOM CRLF Unicode bytes hash exactly");
  let bad = setAnswer(d, "authority_basis", "acting for myself");
  check(answerIssues(bad, "authority_basis").length > 0, "Noncanonical enum is rejected");
  bad = setAnswer(d, "artifact_name", "x".repeat(141));
  check(answerIssues(bad, "artifact_name").length > 0, "Scope cap enforced beyond UI");
  bad = addDetail(d, "support.response_sla");
  bad = setAnswer(bad, "support.response_sla", "3", { asOf: "2026-02-30" });
  check(answerIssues(bad, "support.response_sla").length > 0, "Invalid calendar dates rejected");
  let sensitive = addDetail(d, "entity.registration_number");
  sensitive = setAnswer(sensitive, "entity.registration_number", "PRIVATE-ID-NOT-RETAINED", { verification: "verified", evidence: "local:checked-document" });
  const sb = await bindDeclaration(consent(sensitive), []);
  check(!sb.payload.includes("PRIVATE-ID-NOT-RETAINED"), "Sensitive identifier discarded by unchanged kernel");
  const tampered = structuredClone(b1);
  tampered.record.fields[0].value = "tampered";
  check(!(await verifyDeclaration(tampered, [tampered])).ok, "Tampered stored record rejected");
  const fakeDepth = structuredClone(b1);
  fakeDepth.added = ["identity_verification"];
  check(!(await verifyDeclaration(fakeDepth, [fakeDepth])).ok, "Depth and sweep provenance cannot differ from hashed consent");
  return { status: "PASS", assertions: checks, coverage: "Pure service logic; not browser interaction evidence" };
}

import assert from "node:assert/strict";
import { bindDeclaration, verifyDeclaration, EXPECTED_CHECKSUM } from "../src/binding";
import { addDetail, setAnswer, declineAnswer, growDraft, reviewSentences, depthLabel } from "../src/declaration";
import { hashBytes, hashText } from "../src/terms";
import { fixtureDraft, consent } from "./handshake.test";

// This is a model-level acceptance scenario, NOT a browser or screenshot test.
export default async function acceptanceScenario() {
  const draft = await fixtureDraft();
  const exactBytes = new TextEncoder().encode(draft.terms.text);
  const door2Hash = await hashBytes(exactBytes.buffer);
  assert.equal(door2Hash, draft.answers["terms.hash"].value);
  assert.equal(await hashText(draft.terms.text), door2Hash);
  const v1 = await bindDeclaration(consent(draft), []);
  assert.equal(v1.depth, "Declaration depth: HANDSHAKE");
  assert.equal(v1.record.kernel_checksum, EXPECTED_CHECKSUM);
  let growth = growDraft(v1);
  growth = addDetail(growth, "identity_verification");
  growth = setAnswer(growth, "identity_verification", "self_asserted");
  growth = addDetail(growth, "entity.jurisdiction");
  growth = declineAnswer(growth, "entity.jurisdiction");
  const v2 = await bindDeclaration(consent(growth), [v1]);
  assert.equal(depthLabel(growth), "Declaration depth: CORE + 2 added");
  assert.ok((await verifyDeclaration(v1, [v1,v2])).ok);
  assert.ok((await verifyDeclaration(v2, [v1,v2])).ok);
  return {
    status: "PASS — model-level only",
    readbackSentences: reviewSentences(draft).length,
    generatedTermsHash: door2Hash,
    downloadedByteCount: exactBytes.byteLength,
    byteRoundTrip: "UTF-8 bytes verified in memory; browser download/door-helper walkthrough not evidenced",
    v1: { version: v1.version, hash: v1.record.record_hash, depth: v1.depth, sweepCount: v1.sweepIds.length },
    v2: { version: v2.version, hash: v2.record.record_hash, prior: v2.record.prior_record_hash, depth: v2.depth, sweepCount: v2.sweepIds.length },
    witnessing: "Unwitnessed — local record only.",
    browserAcceptanceEvidence: "UNMET — no interacted screenshots captured by this suite",
  };
}

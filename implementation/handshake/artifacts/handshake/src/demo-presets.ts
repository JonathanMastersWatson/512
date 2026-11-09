import { createDraft, setAnswer, addDetail, declineAnswer, type Draft } from "./declaration";
import { EXIT_PRESET, CHANGE_PRESETS } from "./field-menu";
import { generateTerms, editTerms, hashText, selectDoor } from "./terms";

export const DEMO_PRESETS = [
  { id: 1, name: "Individual publisher", expected: "BOUND", description: "Door 1 · original work · core only" },
  { id: 2, name: "Member library", expected: "BOUND", description: "Door 2 · company · restricted access" },
  { id: 3, name: "Detailed studio", expected: "BOUND", description: "Door 1 · added details · optional safeguard declined" },
  { id: 4, name: "Invalid contact", expected: "UNBOUND", description: "Invalid human contact email" },
  { id: 5, name: "Invalid fingerprint", expected: "UNBOUND", description: "Invalid terms SHA-256 fingerprint" },
] as const;
export type DemoId = typeof DEMO_PRESETS[number]["id"];

/** Answers only. No consent, sweep confirmation, terms confirmation, or binding. */
export async function createDemoDraft(id: DemoId, baseUrl: string, fetchTerms: typeof fetch = fetch): Promise<Draft> {
  const base = new URL(baseUrl);
  let d = createDraft();
  const names = {
    1: ["Original field notes by Avery Reed", "Avery Reed (synthetic individual)", "avery@example.org"],
    2: ["Northstar Member Resource Library", "Northstar Learning Co. (synthetic company)", "members@example.org"],
    3: ["Cedar Studio original design resources", "Cedar Studio cooperative (synthetic)", "studio@example.org"],
    4: ["Demo library — invalid contact", "Synthetic Contact Failure Co.", "not-an-email"],
    5: ["Demo library — invalid fingerprint", "Synthetic Fingerprint Failure Co.", "fingerprint@example.org"],
  }[id];
  for (const [key, value] of Object.entries({
    artifact_name: names[0], accountable_party: names[1], authority_basis: "Owned",
    access: id === 2 ? "Approval required" : "Open to all",
    exit_notice: EXIT_PRESET, "change.notice_method": CHANGE_PRESETS[0], escalation_contact: names[2],
  })) d = setAnswer(d, key, value);

  const detail = (key: string, value: string) => { d = setAnswer(addDetail(d, key), key, value); };
  if (id === 2) {
    detail("access.identity_requirement", "Declared identity");
    detail("change.material_definition", "Changes to access rules or cancellation steps.");
    detail("change.notice_period_days", "14");
    d = setAnswer(d, "change.notice_period_days", "14", { asOf: new Date().toISOString().slice(0, 10) });
  }
  if (id === 3) {
    detail("identity_verification", "self_asserted");
    detail("entity.accountable_human", "Morgan Lane, studio coordinator (synthetic)");
    detail("support.coverage_hours", "Monday to Friday, 09:00–17:00 America/Toronto");
    d = declineAnswer(addDetail(d, "access.sanctions_screening"), "access.sanctions_screening");
  }
  if (id === 1 || id === 3) {
    d = generateTerms(d);
    const url = new URL(`demo/preset-${id}-terms.txt`, base).href;
    const response = await fetchTerms(url);
    if (!response.ok) throw new Error(`Demo terms could not be read (${response.status}).`);
    // Door 1 permits editing generated text. This dated demo edition is publicly
    // available at its stated address; it still requires manual confirmation.
    d = editTerms(d, await response.text());
    d = setAnswer(d, "terms.reference_uri", url);
  } else {
    d = selectDoor(d, "existing");
    const url = new URL("demo/library-terms.txt", base).href;
    const response = await fetchTerms(url);
    if (!response.ok) throw new Error(`Demo terms could not be read (${response.status}).`);
    const text = await response.text();
    d = setAnswer(d, "terms.reference_uri", url);
    d = setAnswer(d, "terms.version", "1.0");
    d = setAnswer(d, "terms.hash", id === 5 ? "not-a-sha256-fingerprint" : await hashText(text), { verification: "self_asserted" });
    // Retain the exact fetched source for the human output; this does not confirm consent.
    d = { ...d, terms: { ...d.terms, text, version: "1.0" } };
  }
  return d;
}

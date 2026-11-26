import assert from "node:assert/strict";
import { draftFromLaunch, LAUNCH_FIELD_MAPPING } from "../src/launch-answers";
import { setAnswer, answerFor, bindingIssues } from "../src/declaration";
import { loadState, saveState } from "../src/storage";
import { CORE_FIELDS } from "@workspace/kernel-512";

export default function testLaunchAnswers() {
  let assertions = 0;
  const check = (value: unknown, message: string) => { assert.ok(value, message); assertions++; };
  const answers = {
    artifact_name: "Synthetic knowledge channel", accountable_party: "Example Operator",
    "entity.accountable_human": "Example Operator, publisher", "entity.human_contact": "different@example.org",
    "entity.legal_type": "Individual", access: "Open to all",
    exit_notice: "Email the human; effective on receipt; past receipts stay valid.",
    "terms.reference_uri": "https://example.org/terms", "terms.version": "v1",
    "change.notice_method": "Email to all parties", escalation_contact: "operator@example.org",
  };
  const { draft, unmapped } = draftFromLaunch(answers);
  check(CORE_FIELDS.every(f => LAUNCH_FIELD_MAPPING[f.id] === f.id), "All 39 canonical IDs map to their own menu field");
  for (const id of Object.keys(answers)) {
    check(draft.answers[id]?.value === answers[id as keyof typeof answers], `${id} maps exactly`);
    check(draft.answers[id].source === "vex-prime", `${id} is labelled by provenance`);
  }
  check(unmapped.length === 0, "Every supplied canonical id has an exact home");
  check(draft.answers["entity.human_contact"].value === "different@example.org", "Independent carried contact is retained");
  check(draft.answers.escalation_contact.value === "operator@example.org", "Distinct contact cannot overwrite visible email");
  check(!draft.bindConsent && !draft.termsRetrievable && draft.sweep === null, "Filled is not agreed");
  check(!draft.answers.authority_basis && !draft.answers["terms.hash"], "Absent core fields stay absent");
  check(answerFor(draft, "support.response_sla") === undefined, "Absent optional answer is not defaulted");
  check(draft.terms.door === "existing" && draft.terms.confirmedText === null, "Carried terms remain unconfirmed");
  check(bindingIssues(draft).length > 0, "An incomplete carried draft cannot bind");
  const edited = setAnswer(draft, "accountable_party", "Edited by operator");
  check(edited.answers.accountable_party.value === "Edited by operator" && !edited.bindConsent, "Editing remains possible without agreement");
  check(draftFromLaunch({}).draft.added.length === 0, "Empty answers do not infer additions");
  check(Object.keys(draftFromLaunch({}).draft.answers).length === 0, "Empty launch stays blank");
  check(draftFromLaunch({ unknown_id: "Never insert" }).unmapped[0] === "unknown_id", "Unknown IDs reported");
  const locationDescriptor = Object.getOwnPropertyDescriptor(globalThis, "location");
  const storageDescriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const values = new Map<string, string>();
  try {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    } });
    Object.defineProperty(globalThis, "location", { configurable: true, writable: true, value: { search: "" } });
    saveState({ draft: edited, records: [], selectedHash: null });
    Object.defineProperty(globalThis, "location", { configurable: true, value: { search: "?handoff=new-reference" } });
    check(Object.keys(loadState().draft.answers).length === 0, "New handoff cannot inherit local answers");
    saveState({ draft: { ...draft, launchInitialized: true }, records: [], selectedHash: null });
    check(loadState().draft.launchInitialized === true, "Reload preserves handoff initialization");
    check(loadState().draft.answers.accountable_party.source === "vex-prime", "Reload preserves provenance");
    Object.defineProperty(globalThis, "location", { configurable: true, value: { search: "" } });
    check(loadState().draft.answers.accountable_party.value === "Edited by operator", "Local workspace remains untouched");
  } finally {
    for (const [key, descriptor] of [["location", locationDescriptor], ["localStorage", storageDescriptor]] as const) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
  return { status: "PASS", assertions };
}

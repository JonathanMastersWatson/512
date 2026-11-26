import { createDraft, setAnswer, addDetail, type Draft } from "./declaration";
import { FIELDS } from "./field-menu";

export const NO_CARRIED_ANSWERS = "No carried answers arrived.";
export const LAUNCH_FIELD_MAPPING: Record<string, string> = Object.fromEntries(FIELDS.map(f => [f.id, f.id]));

/** New, isolated handoff draft: no local answers, inferred choices, terms hash or consent carried over. */
export function draftFromLaunch(answers: Record<string, string>) {
  let draft: Draft = { ...createDraft(), launchAnswersOnly: true };
  const unmapped: string[] = [];
  for (const [id, value] of Object.entries(answers)) {
    if (!Object.hasOwn(LAUNCH_FIELD_MAPPING, id)) { unmapped.push(id); continue; }
    const field = FIELDS.find(f => f.id === id)!;
    draft = setAnswer(field.core ? draft : addDetail(draft, id), id, value,
      { source: "vex-prime", carriedValue: value });
  }
  // Show the existing-terms inputs when an address/version was actually supplied.
  // This does not confirm terms, infer a hash, or attest retrieval.
  if (Object.hasOwn(answers, "terms.reference_uri") || Object.hasOwn(answers, "terms.version"))
    draft.terms = { ...draft.terms, door: "existing" };
  return { draft, unmapped };
}

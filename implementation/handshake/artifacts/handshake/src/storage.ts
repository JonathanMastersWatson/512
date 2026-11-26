import { createDraft, type Draft, type BoundDeclaration } from "./declaration";
import { FIELDS, CORE_IDS } from "./field-menu";
export type StoredState = { draft: Draft; records: BoundDeclaration[]; selectedHash: string | null };
const KEY = "512-handshake-local-v1";
// A new handoff never inherits another handoff's answers, consent or bound history.
function storageKey() {
  const params = new URLSearchParams(typeof location === "undefined" ? "" : location.search);
  const ref = params.get("handoff");
  return ref ? `${KEY}:handoff:${ref}` : KEY;
}
export function loadState(): StoredState {
  const raw = localStorage.getItem(storageKey());
  if (raw === null) return { draft: createDraft(), records: [], selectedHash: null };
  const state = JSON.parse(raw) as StoredState;
  if (!state || typeof state !== "object" || !Array.isArray(state.records) || !state.draft
    || !state.draft.answers || !Array.isArray(state.draft.added) || !state.draft.terms) {
    throw new Error("Saved local declaration is invalid. No data was overwritten.");
  }
  const allowed = new Set(FIELDS.map(f => f.id));
  if (state.draft.added.some(id => !allowed.has(id) || CORE_IDS.includes(id))
    || new Set(state.draft.added).size !== state.draft.added.length
    || !["generated", "existing"].includes(state.draft.terms.door)
    || !Array.isArray(state.draft.terms.history)
    || state.records.some(record => !record.record || !Array.isArray(record.record.fields) || !Array.isArray(record.added))) {
    throw new Error("Saved local declaration contains invalid fields. No data was overwritten.");
  }
  for (const [id, answer] of Object.entries(state.draft.answers)) {
    if (!allowed.has(id) || !answer || !["value", "declined"].includes(answer.state) || typeof answer.value !== "string") {
      throw new Error("Saved local answers are invalid. No data was overwritten.");
    }
  }
  return state;
}
export function saveState(state: StoredState): void {
  const safe = structuredClone(state);
  for (const field of FIELDS.filter(f => f.definition.sensitive)) {
    const answer = safe.draft.answers[field.id];
    if (answer?.state === "value") answer.value = "";
  }
  localStorage.setItem(storageKey(), JSON.stringify(safe));
}

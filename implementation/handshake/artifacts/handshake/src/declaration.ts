import type { BindRecord } from "@workspace/kernel-512";
import { CORE_IDS, FIELDS, EXIT_PRESET, CHANGE_PRESETS, fieldById, type Panel } from "./field-menu";
import { initialTerms, type TermsState } from "./terms";

export type Answer = {
  state: "value" | "declined"; value: string; asOf?: string;
  source?: "vex-prime"; carriedValue?: string;
  verification?: "self_asserted" | "verifiable" | "verified"; evidence?: string;
};
export type Draft = {
  launchAnswersOnly?: boolean; launchInitialized?: boolean;
  answers: Record<string, Answer>; added: string[]; version: number; priorHash: string | null;
  sweep: { ids: string[]; confirmedAt: string } | null;
  bindConsent: boolean; termsRetrievable: boolean; terms: TermsState;
};
export type BoundDeclaration = {
  version: number; added: string[]; record: BindRecord; payload: string; depth: string;
  sweepIds: string[]; createdAt: string; terms: TermsState; checks: Record<string, boolean>;
};
export function createDraft(): Draft {
  return { answers: {}, added: [], version: 1, priorHash: null, sweep: null,
    bindConsent: false, termsRetrievable: false, terms: initialTerms() };
}
export function setAnswer(d: Draft, id: string, value: string, extra: Partial<Answer> = {}): Draft {
  fieldById(id);
  if (!CORE_IDS.includes(id) && !d.added.includes(id)) throw new Error("Add this field before answering it.");
  const next: Draft = { ...d, sweep: null, bindConsent: false,
    answers: { ...d.answers, [id]: { ...d.answers[id], ...extra, state: "value", value } } };
  if (["artifact_name", "accountable_party", "authority_basis", "access", "exit_notice", "change.notice_method", "escalation_contact"].includes(id)
      && d.answers[id]?.value !== value && d.terms.door === "generated" && d.terms.confirmedText !== null) {
    next.terms = { ...d.terms, confirmedText: null, hash: "",
      history: [...d.terms.history, { version: d.terms.version, text: d.terms.confirmedText, hash: d.terms.hash }] };
    next.answers["terms.hash"] = { state: "value", value: "" };
  }
  return next;
}
export function declineAnswer(d: Draft, id: string): Draft {
  if (!d.added.includes(id) || CORE_IDS.includes(id)) throw new Error("Only an added detail can be declined individually.");
  return { ...d, sweep: null, bindConsent: false, answers: { ...d.answers, [id]: { state: "declined", value: "" } } };
}
export function addDetail(d: Draft, id: string): Draft {
  const field = fieldById(id);
  if (field.core) throw new Error("This field is already core.");
  if (d.added.includes(id)) return d;
  return { ...d, added: [...d.added, id], answers: { ...d.answers,
    [id]: d.answers[id] ?? { state: "declined", value: "" } }, sweep: null, bindConsent: false };
}
/** Optional details begin declined in the draft; only final consent adopts them. */
export function answerFor(d: Draft, id: string): Answer | undefined {
  return d.answers[id] ?? (fieldById(id).core || d.launchAnswersOnly ? undefined : { state: "declined", value: "" });
}
export function sweepIds(d: Draft): string[] {
  return FIELDS.filter(f => !f.core && f.id !== "entity.human_contact" && !d.added.includes(f.id)).map(f => f.id).sort();
}
export function confirmSweep(d: Draft): Draft {
  return { ...d, sweep: { ids: sweepIds(d), confirmedAt: new Date().toISOString() }, bindConsent: false };
}
/** One explicit final consent adopts the displayed answers and default declines. */
export function confirmBindConsent(d: Draft, checked: boolean): Draft {
  return checked ? { ...confirmSweep(d), bindConsent: true, termsRetrievable: true }
    : { ...d, sweep: null, bindConsent: false, termsRetrievable: false };
}
export function isSweepConfirmed(d: Draft): boolean {
  return d.sweep !== null && JSON.stringify(d.sweep.ids) === JSON.stringify(sweepIds(d));
}
function validDate(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
export function answerIssues(d: Draft, id: string): string[] {
  const field = fieldById(id), a = answerFor(d, id), label = field.label;
  if (a?.state === "declined") return field.core ? [`${label} is required.`] : [];
  if (!a || !a.value.trim()) return [`${label} needs an answer.`];
  if (a.value.length > field.cap) return [`${label} exceeds ${field.cap} characters.`];
  if (field.rows > 1 && a.value.split(/\r?\n/).length > field.rows) return [`${label} exceeds ${field.rows} lines.`];
  const def = field.definition;
  if (def.type === "enum" && !def.options?.includes(a.value)) return [`${label} must use a canonical choice.`];
  if (def.type === "contact" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.value)) return [`${label} needs a valid email.`];
  if (/uri|url/.test(id)) {
    try { const u = new URL(a.value); if (!["http:", "https:"].includes(u.protocol) || !u.hostname) throw new Error(); }
    catch { return [`${label} needs a public HTTP(S) address.`]; }
  }
  if (def.type === "metric-with-as-of-date" && (!/^\d+(?:\.\d+)?$/.test(a.value) || !validDate(a.asOf))) return [`${label} needs a non-negative number and valid as-of date.`];
  if (def.type === "identifier-with-verification-class") {
    if (!a.verification || !["self_asserted", "verifiable", "verified"].includes(a.verification)) return [`${label} needs a verification class.`];
    if (def.sensitive && (a.verification !== "verified" || !a.evidence?.trim())) return [`${label} must be verified with an evidence reference; its identifier will not be retained.`];
    if (a.evidence && a.evidence.length > 2048) return [`${label} evidence reference exceeds 2048 characters.`];
    if (a.verification === "verified" && !a.evidence?.trim()) return [`${label} needs a verification evidence reference.`];
  }
  if (/hash/.test(id) && !/^[a-f0-9]{64}$/i.test(a.value)) return [`${label} needs a 64-character SHA-256 fingerprint.`];
  if (id === "exit_notice" && a.value !== EXIT_PRESET) return ["Choose the exit preset."];
  if (id === "change.notice_method" && !CHANGE_PRESETS.includes(a.value)) return ["Choose a change-notice preset."];
  return [];
}
export function panelComplete(d: Draft, panel: Panel): boolean {
  if (panel === "VII") return bindingIssues(d).length === 0;
  return FIELDS.filter(f => f.panel === panel && (f.core || d.added.includes(f.id)))
    .every(f => answerIssues(d, f.id).length === 0)
    && (panel !== "IV" || d.terms.door !== "generated" || (d.terms.confirmedText === d.terms.text && !!d.terms.hash));
}
export function bindingIssues(d: Draft): string[] {
  const issues = [...CORE_IDS, ...d.added].flatMap(id => answerIssues(d, id));
  if (d.terms.door === "generated" && (!d.terms.confirmedText || d.terms.confirmedText !== d.terms.text
    || d.answers["terms.hash"]?.value !== d.terms.hash)) issues.push("Confirm the exact displayed generated terms.");
  if (!isSweepConfirmed(d) || !d.termsRetrievable || !d.bindConsent)
    issues.push("Confirm the final consent to bind your answers and declined optional details, with publicly available terms.");
  return issues;
}
export function depthLabel(d: Pick<Draft, "added">): string {
  return d.added.length === 0 ? "Declaration depth: HANDSHAKE" : `Declaration depth: CORE + ${d.added.length} added`;
}
export function reviewSentences(d: Draft): { id: string; text: string }[] {
  return FIELDS.filter(f => f.core || d.added.includes(f.id)).map(f => {
    const a = answerFor(d, f.id);
    const value = a?.state === "declined" ? "explicitly declined"
      : !a?.value ? "not yet answered"
      : f.definition.sensitive ? `verified without retaining the identifier; evidence: ${a.evidence ?? "missing"}`
      : a.value + (a.asOf ? ` ${f.definition.unit ?? ""}, as of ${a.asOf}` : "");
    return { id: f.id, text: `${f.label}: ${value}.` };
  });
}
export function growDraft(b: BoundDeclaration): Draft {
  const answers: Record<string, Answer> = {};
  for (const f of b.record.fields) {
    if (!CORE_IDS.includes(f.id) && !b.added.includes(f.id)) continue;
    const v = f.value;
    answers[f.id] = { state: f.state === "declared_null" ? "declined" : "value",
      value: typeof v === "string" ? v : v && typeof v === "object" && "identifier" in v ? v.identifier ?? ""
        : v && typeof v === "object" && "value" in v ? String(v.value) : "",
      ...(v && typeof v === "object" && "as_of_date" in v ? { asOf: v.as_of_date } : {}),
      ...(v && typeof v === "object" && "verification_class" in v ? { verification: v.verification_class, evidence: v.evidence_ref } : {}),
    };
    // Sensitive identifiers were deliberately discarded. They require new evidence before rebinding.
    if (f.state === "declared_value" && fieldById(f.id).definition.sensitive) answers[f.id].value = "";
  }
  return { answers, added: [...b.added], version: b.version + 1, priorHash: b.record.record_hash, sweep: null,
    bindConsent: false, termsRetrievable: false, terms: structuredClone(b.terms) };
}

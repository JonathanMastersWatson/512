import { sha256Hex } from "@workspace/kernel-512";
import { answerIssues, type Draft } from "./declaration";
import { CORE_IDS } from "./field-menu";

export type TermsState = {
  door: "generated" | "existing"; text: string; confirmedText: string | null; hash: string;
  version: string; revision: number; history: { version: string; text: string; hash: string }[]; sourceSignature: string;
};
export function initialTerms(): TermsState {
  return { door: "generated", text: "", confirmedText: null, hash: "", version: "", revision: 0, history: [], sourceSignature: "" };
}
const sourceIds = ["artifact_name", "accountable_party", "authority_basis", "access", "exit_notice", "change.notice_method", "escalation_contact"];
export function canGenerate(d: Draft): boolean {
  return sourceIds.every(id => d.answers[id]?.state === "value" && answerIssues(d, id).length === 0);
}
export function generateTerms(d: Draft): Draft {
  if (!canGenerate(d)) throw new Error("Complete panels I, II, III, V and VI before generating terms.");
  const revision = d.terms.revision + 1, version = `v1.${revision - 1}`;
  const value = (id: string) => d.answers[id]?.value ?? "";
  const history = [...d.terms.history];
  if (d.terms.confirmedText && d.terms.hash) history.push({ version: d.terms.version, text: d.terms.confirmedText, hash: d.terms.hash });
  const text = [
    `MY TERMS — ${value("artifact_name")}`,
    `Version ${version} — written from my own answers, ${new Date().toISOString().slice(0, 10)}`,
    "",
    `Who is accountable: ${value("accountable_party")}. Authority basis: ${value("authority_basis")}.`,
    `What I offer: ${value("artifact_name")}.`,
    `Who may take part: ${value("access")}.`,
    `How a party leaves: ${value("exit_notice")}`,
    `How changes are announced: ${value("change.notice_method")}. Nothing changes silently.`,
    `Which human answers: ${value("accountable_party")}, ${value("escalation_contact")}`,
    "What is not stated here is not promised.",
  ].join("\n");
  return { ...d, sweep: null, bindConsent: false,
    answers: { ...d.answers, "terms.hash": { state: "value", value: "" }, "terms.version": { state: "value", value: version } },
    terms: { ...d.terms, door: "generated", revision, version, text, hash: "", confirmedText: null, history,
      sourceSignature: JSON.stringify(sourceIds.map(id => value(id))) } };
}
export function editTerms(d: Draft, text: string): Draft {
  if (text.length > 12000) throw new Error("Terms exceed 12000 characters.");
  return { ...d, sweep: null, bindConsent: false,
    answers: { ...d.answers, "terms.hash": { state: "value", value: "" } },
    terms: { ...d.terms, text, confirmedText: null, hash: "",
      history: d.terms.confirmedText && d.terms.hash
        ? [...d.terms.history, { version: d.terms.version, text: d.terms.confirmedText, hash: d.terms.hash }]
        : d.terms.history } };
}
export async function hashText(text: string): Promise<string> { return sha256Hex(text); }
export async function hashBytes(bytes: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}
export async function confirmTerms(d: Draft): Promise<Draft> {
  if (!d.terms.text.trim() || !d.terms.version) throw new Error("Generate and review terms before confirming.");
  const hash = await hashText(d.terms.text);
  return { ...d, sweep: null, bindConsent: false,
    terms: { ...d.terms, hash, confirmedText: d.terms.text },
    answers: { ...d.answers,
      "terms.version": { state: "value", value: d.terms.version },
      "terms.hash": { state: "value", value: hash, verification: "self_asserted" } } };
}
export function selectDoor(d: Draft, door: TermsState["door"]): Draft {
  if (d.terms.door === door) return d;
  return { ...d, bindConsent: false, sweep: null, terms: { ...d.terms, door, hash: "", confirmedText: null },
    answers: { ...d.answers, "terms.hash": { state: "value", value: "" } } };
}
export function downloadTerms(d: Draft): void {
  if (d.terms.confirmedText !== d.terms.text || !d.terms.hash) throw new Error("Confirm terms before downloading.");
  const blob = new Blob([new TextEncoder().encode(d.terms.text)], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = `512-terms-${d.terms.version}.txt`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function activeCoreTerms(d: Draft): boolean {
  return CORE_IDS.filter(id => id.startsWith("terms.")).every(id => !!d.answers[id]?.value);
}

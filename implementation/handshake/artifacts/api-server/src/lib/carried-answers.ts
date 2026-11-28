import { CORE_FIELDS, type DraftField } from "@workspace/kernel-512";
import { DeliveryError } from "./handoff-auth";

export type CarriedAnswer = string | { declined: true } | { metric: number; as_of: string }
  | { identifier: string; verification: "self_asserted" | "verifiable" | "verified"; evidence_ref?: string };
const exitPreset = "Email the human; effective on receipt; past receipts stay valid.";
const changePresets = ["New terms version posted at the terms address before it takes effect", "Email to all parties"];
const shape = (v: Record<string, unknown>, required: string[], optional: string[] = []) =>
  required.every(k => Object.hasOwn(v, k)) && Object.keys(v).every(k => [...required, ...optional].includes(k));
function invalid(id: string, reason: string): never {
  throw new DeliveryError(422, `Invalid carried answer for ${id}: ${reason}. Nothing bound.`, "HANDSHAKE_ANSWER_INVALID");
}
function decimal(number: number): string {
  const [mantissa, exponent] = String(number).split("e");
  if (exponent === undefined) return mantissa;
  const digits = mantissa.replace(".", ""), point = mantissa.split(".")[0].length + Number(exponent);
  return point <= 0 ? `0.${"0".repeat(-point)}${digits}`
    : point >= digits.length ? digits + "0".repeat(point - digits.length)
    : `${digits.slice(0, point)}.${digits.slice(point)}`;
}
export function validateCarriedAnswers(answers: Record<string, unknown>, structured = false): DraftField[] {
  return Object.entries(answers).map(([id, input]) => {
    const def = CORE_FIELDS.find(f => f.id === id);
    if (!def) throw new DeliveryError(422, `Unknown carried answer id: ${id}. Nothing bound.`, "HANDSHAKE_ANSWER_INVALID");
    let value: string, extra: Partial<DraftField> = {};
    if (typeof input === "string") {
      value = input;
      if (def.type === "metric-with-as-of-date" || def.type === "identifier-with-verification-class")
        invalid(id, "required structured metadata is missing");
    } else {
      if (!structured || !input || typeof input !== "object" || Array.isArray(input)) invalid(id, "unsupported answer shape");
      const a = input as Record<string, unknown>;
      if (shape(a, ["declined"]) && a.declined === true) {
        if (def.tier !== "DEEP") invalid(id, "a CORE answer cannot be declined");
        return { id, state: "declared_null", value: null };
      }
      if (def.type === "metric-with-as-of-date" && shape(a, ["metric", "as_of"])) {
        if (typeof a.metric !== "number" || !Number.isFinite(a.metric) || a.metric < 0)
          invalid(id, "a non-negative number is required");
        if (typeof a.as_of !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(a.as_of)
          || !Number.isFinite(Date.parse(a.as_of)) || new Date(a.as_of).toISOString().slice(0, 10) !== a.as_of)
          invalid(id, "a valid YYYY-MM-DD as_of is required");
        value = decimal(a.metric); extra.as_of_date = a.as_of;
      } else if (def.type === "identifier-with-verification-class"
        && shape(a, ["identifier", "verification"], ["evidence_ref"])) {
        if (typeof a.identifier !== "string" || !["self_asserted", "verifiable", "verified"].includes(String(a.verification))
          || a.evidence_ref !== undefined && typeof a.evidence_ref !== "string") invalid(id, "invalid identifier metadata");
        const verification = a.verification as "self_asserted" | "verifiable" | "verified";
        const evidence = a.evidence_ref as string | undefined;
        if (evidence && evidence.length > 2048) invalid(id, "evidence_ref exceeds 2048 characters");
        if (verification === "verified" && !evidence?.trim()) invalid(id, "verified requires a non-empty evidence_ref");
        if (def.sensitive && (verification !== "verified" || !evidence?.trim()))
          invalid(id, "sensitive identifier requires verified and a non-empty evidence_ref");
        value = a.identifier; extra = { verification_class: verification, evidence_ref: evidence };
      } else invalid(id, "unsupported answer shape");
    }
    const cap = id === "artifact_name" ? 140 : id === "accountable_party" || id === "terms.version" ? 80
      : def.type === "contact" ? 254 : /uri|url/.test(id) ? 2048 : /hash/.test(id) ? 64 : 420;
    if (!value.trim() || value.length > cap) invalid(id, `a non-empty value of at most ${cap} characters is required`);
    if (["counterparty_exit_path", "change.material_definition"].includes(id) && value.split(/\r?\n/).length > 3)
      invalid(id, "at most three lines are allowed");
    if (def.type === "enum" && !def.options?.includes(value)) invalid(id, "must use a canonical choice");
    if (def.type === "contact" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) invalid(id, "a valid email is required");
    if (["terms.reference_uri", "change.changelog_url", "support.status_page_url"].includes(id)) {
      try { const u = new URL(value); if (!["http:", "https:"].includes(u.protocol) || !u.hostname) throw new Error(); }
      catch { invalid(id, "a public HTTP(S) address is required"); }
    }
    if (/hash/.test(id) && !/^[a-f0-9]{64}$/i.test(value)) invalid(id, "a 64-character SHA-256 fingerprint is required");
    if (id === "exit_notice" && value !== exitPreset) invalid(id, "choose the exit preset");
    if (id === "change.notice_method" && !changePresets.includes(value)) invalid(id, "choose a change-notice preset");
    return { id, state: "declared_value", value, ...extra };
  });
}

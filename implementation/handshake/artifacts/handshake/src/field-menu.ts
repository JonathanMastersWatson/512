import { CORE_FIELDS, QUESTION_SPINE, type FieldDefinition } from "@workspace/kernel-512";

export const PANEL_IDS = ["I", "II", "III", "IV", "V", "VI", "VII"] as const;
export type Panel = (typeof PANEL_IDS)[number];
export const OVERFLOW_LINE = "Need more room? Put the full detail in a document and use its address or reference here.";
export const EXIT_PRESET = "Email the human; effective on receipt; past receipts stay valid.";
export const CHANGE_PRESETS = [
  "New terms version posted at the terms address before it takes effect",
  "Email to all parties",
];
export const CORE_IDS = [
  "artifact_name", "accountable_party", "authority_basis", "access", "exit_notice",
  "terms.reference_uri", "terms.version", "terms.hash", "change.notice_method", "escalation_contact",
];
export const MIRRORED_CONTACT = "entity.human_contact";
const labels: Record<string, string> = {
  artifact_name: "What are you offering?",
  accountable_party: "Accountable person / organization",
  authority_basis: "Authority basis",
  identity_verification: "Identity verification",
  access: "Who may take part?",
  exit_notice: "How does a party leave?",
  counterparty_exit_path: "Exit / cancellation steps",
  "terms.reference_uri": "Terms address",
  "terms.version": "Terms version",
  "terms.hash": "Terms SHA-256",
  "terms.counterparty_class": "Counterparty class",
  "terms.equality": "Equality across parties",
  "change.notice_method": "How are changes announced?",
  escalation_contact: "Human contact email",
  "entity.human_contact": "Accountable party contact email",
  "entity.legal_type": "Legal entity type",
  "entity.jurisdiction": "Jurisdiction of incorporation / residence",
  "entity.registration_number": "Registration number",
  "identity.lei": "LEI",
  "identity.duns": "D-U-N-S number",
  "entity.registered_address": "Registered address",
  "entity.accountable_human": "Accountable person + title",
  "entity.business_license": "Business licence number",
  "rights.chain_of_title_hash": "Chain-of-title document hash",
  "content.editorial_policy_hash": "Preparation policy",
  "content.corrections_log": "Corrections log reference",
  "rights.ip_disputes": "Rights disputes",
  "access.identity_requirement": "What must a participant prove about who they are?",
  "access.geographic_restrictions": "Geographic restrictions",
  "access.approval_sla": "Approval time",
  "access.sanctions_screening": "Sanctions screening",
  "exit.notice_period_days": "Notice period in days",
  "change.material_definition": "What counts as a material change?",
  "change.notice_period_days": "Change notice period in days",
  "change.changelog_url": "Change log address",
  "support.response_sla": "Response time",
  "support.coverage_hours": "Coverage hours + timezone",
  "support.secondary_contact": "Secondary contact",
  "support.status_page_url": "Status page address",
};
const descriptions = [
  "Start with what you offer, who stands behind it, and their authority to act.",
  "State who can participate. Use the canonical choices exactly as written.",
  "Make leaving straightforward. Prior receipts remain valid.",
  "A public address, a version, and a fingerprint of the exact words.",
  "No silent changes. Choose how affected parties will be told.",
  "Name the human who answers when something cannot be verified.",
  "Read your declaration, confirm once, then bind. Optional details are already set to Decline to answer.",
];
export const PANELS = QUESTION_SPINE.map((q, index) => ({
  id: q.numeral, title: q.numeral === "VII" ? "Are you ready to bind these answers exactly as written?" : q.canonical,
  label: q.stepLabel, description: descriptions[index],
}));
export type Field = {
  id: string; label: string; panel: Panel; core: boolean;
  cap: number; rows: number; definition: FieldDefinition;
};
export const FIELDS: Field[] = CORE_FIELDS.map(definition => ({
  id: definition.id, label: labels[definition.id] ?? definition.id, panel: definition.panel,
  core: CORE_IDS.includes(definition.id), definition,
  cap: definition.id === "artifact_name" ? 140 : definition.id === "accountable_party" ? 80
    : definition.id === "terms.hash" ? 64 : definition.id === "terms.version" ? 80
    : definition.type === "contact" ? 254
    : /uri|url/.test(definition.id) ? 2048
    : /hash/.test(definition.id) ? 64 : 420,
  rows: ["counterparty_exit_path", "change.material_definition"].includes(definition.id) ? 3 : 1,
}));
export function fieldById(id: string): Field {
  const field = FIELDS.find(f => f.id === id);
  if (!field) throw new Error(`Unknown menu field: ${id}`);
  return field;
}
export function fieldsForPanel(panel: Panel, added: string[]): Field[] {
  return FIELDS.filter(f => f.panel === panel && (f.core || added.includes(f.id)));
}
export function addableForPanel(panel: Panel): Field[] {
  return FIELDS.filter(f => f.panel === panel && !f.core && f.id !== MIRRORED_CONTACT);
}

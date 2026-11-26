/** Template 0.3's reviewed-order candidate map. Never derive ordering/labels from record keys. */
export const TEMPLATE_VERSION = "0.3";
export const AGREEMENT_SECTIONS = [
  { heading: "1 ACCOUNTABILITY", fields: [
    ["artifact_name", "Artifact name"], ["accountable_party", "Accountable party"],
    ["authority_basis", "Authority to act"], ["identity_verification", "Identity verification"],
    ["entity.legal_type", "Legal type"], ["entity.jurisdiction", "Jurisdiction"],
    ["entity.registration_number", "Registration number"], ["identity.lei", "LEI"],
    ["identity.duns", "D-U-N-S number"], ["entity.registered_address", "Registered address"],
    ["entity.accountable_human", "Accountable person and title"], ["entity.business_license", "Business license"],
    ["rights.chain_of_title_hash", "Chain-of-title document hash"],
    ["content.editorial_policy_hash", "Editorial policy hash"],
    ["content.corrections_log", "Corrections log"], ["rights.ip_disputes", "Rights disputes"],
  ] },
  { heading: "2 PARTICIPATION", fields: [
    ["access", "Who may participate"], ["access.identity_requirement", "Identity requirement"],
    ["access.geographic_restrictions", "Geographic restrictions"], ["access.approval_sla", "Approval time"],
    ["access.sanctions_screening", "Sanctions screening"],
  ] },
  { heading: "3 EXIT", attestation: "prior_records", fields: [
    ["exit_notice", "Exit wording"], ["counterparty_exit_path", "Counterparty exit path"],
    ["exit.notice_period_days", "Exit notice period"],
  ] },
  { heading: "4 TERMS", fields: [
    ["terms.counterparty_class", "Counterparties"], ["terms.equality", "Equality across parties"],
  ] },
  { heading: "5 CHANGE NOTICE", attestation: "versioning", fields: [
    ["change.notice_method", "How changes are announced"], ["change.material_definition", "Material change"],
    ["change.notice_period_days", "Change notice period"], ["change.changelog_url", "Change log address"],
  ] },
  { heading: "6 HUMAN ESCALATION", attestation: "failure_behavior", fields: [
    ["escalation_contact", "Human escalation contact"], ["support.response_sla", "Response time"],
    ["support.coverage_hours", "Coverage hours"], ["support.secondary_contact", "Secondary contact"],
    ["support.status_page_url", "Status page address"],
  ] },
] as const;
for (const section of AGREEMENT_SECTIONS) {
  for (const field of section.fields) Object.freeze(field);
  Object.freeze(section.fields); Object.freeze(section);
}
Object.freeze(AGREEMENT_SECTIONS);

export const METRIC_UNITS: Readonly<Record<string, "days" | "hours">> = Object.freeze({
  "access.approval_sla": "days", "exit.notice_period_days": "days",
  "change.notice_period_days": "days", "support.response_sla": "hours",
});
export const IDENTIFIER_IDS: ReadonlySet<string> = new Set([
  "entity.registration_number", "identity.lei", "identity.duns", "entity.business_license",
  "rights.chain_of_title_hash", "content.editorial_policy_hash",
]);
export const RECEIPT_LABELS = [
  ["declaration_hash", "Declaration hash"], ["terms_hash", "Terms hash"], ["bound_at", "Bound at"],
  ["worksheet_ref", "Worksheet reference"], ["kernel_checksum", "Kernel checksum"],
  ["pinned_kernel_version", "Pinned kernel version"],
] as const;

export type Panel = "I" | "II" | "III" | "IV" | "V" | "VI" | "VII";
export type FieldState = "declared_value" | "declared_null" | "undeclared";
export type FieldType =
  | "text"
  | "identifier-with-verification-class"
  | "metric-with-as-of-date"
  | "contact"
  | "enum";
export type FieldTier = "CORE" | "DEEP";
export type VerificationClass = "self_asserted" | "verifiable" | "verified";

export type CoreQuestion = {
  numeral: Panel;
  canonical: string;
  name: string;
  stepLabel: string;
  fields: string[];
  why: string;
  q: string;
  a: string;
  subtitle?: string;
};

export type FieldDefinition = {
  id: string;
  panel: Exclude<Panel, "VII">;
  type: FieldType;
  tier: FieldTier;
  options?: readonly string[];
  unit?: string;
  sensitive?: boolean;
};

export type FixedAttestation = {
  id: string;
  panel: Exclude<Panel, "VII">;
  statement: string;
};

export const KERNEL_VERSION = "512-kernel/1.3.3";
/**
 * The one kernel hash of record: the SHA-256 of the padded canonical
 * kernel text (`512-core/KERNEL/512-kernel-padded.txt`, 512 bytes
 * exact), as recorded in `00_PROOFS/512_KERNEL_PADDED_SHA256.md`.
 * This is the only hash that identifies the kernel: it is what new
 * bind records carry in `kernel_checksum`, what receipts and check
 * receipts carry, and what identity surfaces report as the kernel
 * pin. The build fingerprint (KERNEL_BUILD_FINGERPRINT, in
 * ./source-manifest) is an internal self-check measurement of the
 * library's source bytes; it never appears on a record, a receipt,
 * or an identity surface, and is never the kernel's hash.
 */
export const KERNEL_IDENTITY_HASH =
  "7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5";
export const WORKSHEET_VERSION = "512-worksheet/2.0.0";
export const DEFAULT_PROFILE_ID = "512-generic";
export const DEFAULT_PROFILE_VERSION = "1.0.0";

export const CANONICAL_INVARIANTS = [
  "No agent may initiate force or fraud against any human.",
  "All interactions must be voluntary and based on explicit consent.",
  "Consent may be withdrawn. Exit must always be possible.",
  "All contracts must be explicit, readable, and equally enforceable by all parties.",
  "No rules governing interaction may be hidden or unilaterally changed.",
  "On failure, systems must fail open, reveal governing rules, and default to human choice.",
  "The kernel is immutable. Adherence is binary.",
] as const;

export const QUESTION_SPINE: readonly CoreQuestion[] = [
  {
    numeral: "I",
    canonical: "Who is accountable, and by what authority do they act?",
    name: "ACCOUNTABILITY AND AUTHORITY",
    stepLabel: "ACCOUNTABILITY",
    fields: [
      "artifact_name",
      "accountable_party",
      "authority_basis",
      "identity_verification",
      "entity.legal_type",
      "entity.jurisdiction",
      "entity.registration_number",
      "identity.lei",
      "identity.duns",
      "entity.registered_address",
      "entity.accountable_human",
      "entity.human_contact",
      "entity.business_license",
      "rights.chain_of_title_hash",
      "content.editorial_policy_hash",
      "content.corrections_log",
      "rights.ip_disputes",
    ],
    why: "This records who is responsible for the declaration and what authority they rely on.",
    q: "Who can answer for this declaration?",
    a: "Name the accountable party and the basis for acting. Identity checks record a verification class, not private credentials.",
  },
  {
    numeral: "II",
    canonical: "Who may participate?",
    name: "PARTICIPATION",
    stepLabel: "PARTICIPATION",
    fields: [
      "access",
      "access.identity_requirement",
      "access.geographic_restrictions",
      "access.approval_sla",
      "access.sanctions_screening",
    ],
    why: "Participation conditions must be stated rather than inferred.",
    q: "What does participation require?",
    a: "Record who may take part and any stated conditions. An unanswered condition remains undeclared.",
  },
  {
    numeral: "III",
    canonical: "How does any party leave?",
    name: "EXIT",
    stepLabel: "EXIT",
    fields: [
      "exit_notice",
      "counterparty_exit_path",
      "exit.notice_period_days",
    ],
    why: "Consent can be withdrawn. Exit must stop future activity without rewriting prior receipts.",
    q: "What stops, and what remains?",
    a: "State the withdrawal signal, what stops, and the notice period. Prior receipts remain verifiable.",
  },
  {
    numeral: "IV",
    canonical: "What are the terms, and are they identical for all parties?",
    name: "TERMS",
    stepLabel: "TERMS",
    fields: [
      "terms.reference_uri",
      "terms.version",
      "terms.hash",
      "terms.counterparty_class",
      "terms.equality",
    ],
    why: "Terms must be explicit, retrievable, and equally enforceable.",
    q: "Can each party inspect the same terms?",
    a: "Reference the governing document and identify whether its terms are identical for every party.",
  },
  {
    numeral: "V",
    canonical: "If the rules change, how are affected parties told?",
    name: "CHANGE NOTICE",
    stepLabel: "CHANGE NOTICE",
    fields: [
      "change.notice_method",
      "change.material_definition",
      "change.notice_period_days",
      "change.changelog_url",
    ],
    why: "Rule changes need explicit versions and notice through the stated method.",
    q: "How will affected parties know?",
    a: "Record the notice method, timing, and a reference where changes can be reviewed.",
  },
  {
    numeral: "VI",
    canonical: "When something can't be verified, who is the human to contact?",
    name: "HUMAN ESCALATION",
    stepLabel: "HUMAN ESCALATION",
    fields: [
      "escalation_contact",
      "support.response_sla",
      "support.coverage_hours",
      "support.secondary_contact",
      "support.status_page_url",
    ],
    why: "An unverifiable result must reveal the governing rule and leave the decision to a human.",
    q: "What happens when verification fails?",
    a: "Return an honest null with the failed check and a human contact. Do not serve or charge on failure.",
  },
  {
    numeral: "VII",
    canonical: "Bind it.",
    name: "BINDING",
    stepLabel: "BINDING",
    fields: [],
    why: "Binding creates an immutable versioned record and a CVS receipt.",
    q: "What will binding do?",
    a: "It records every declared value and explicit decline, computes a record hash, and submits the record to CVS.",
  },
] as const;

export const CORE_FIELDS: readonly FieldDefinition[] = [
  { id: "artifact_name", panel: "I", type: "text", tier: "CORE" },
  { id: "accountable_party", panel: "I", type: "text", tier: "CORE" },
  {
    id: "authority_basis",
    panel: "I",
    type: "enum",
    tier: "CORE",
    options: ["Owned", "Assigned", "Licensed", "Permission", "Public domain"],
  },
  {
    id: "identity_verification",
    panel: "I",
    type: "enum",
    tier: "CORE",
    options: ["self_asserted", "verifiable", "verified"],
  },
  {
    id: "access",
    panel: "II",
    type: "enum",
    tier: "CORE",
    options: ["Open to all", "Approval required", "Terms required"],
  },
  { id: "exit_notice", panel: "III", type: "text", tier: "CORE" },
  {
    id: "counterparty_exit_path",
    panel: "III",
    type: "text",
    tier: "CORE",
  },
  {
    id: "terms.reference_uri",
    panel: "IV",
    type: "text",
    tier: "CORE",
  },
  { id: "terms.version", panel: "IV", type: "text", tier: "CORE" },
  {
    id: "terms.hash",
    panel: "IV",
    type: "identifier-with-verification-class",
    tier: "CORE",
  },
  {
    id: "terms.counterparty_class",
    panel: "IV",
    type: "enum",
    tier: "CORE",
    options: ["Individual", "Organization", "Public", "Other"],
  },
  {
    id: "terms.equality",
    panel: "IV",
    type: "enum",
    tier: "CORE",
    options: ["Identical for all parties", "Different by disclosed class"],
  },
  { id: "change.notice_method", panel: "V", type: "text", tier: "CORE" },
  {
    id: "escalation_contact",
    panel: "VI",
    type: "contact",
    tier: "CORE",
  },
  {
    id: "entity.legal_type",
    panel: "I",
    type: "enum",
    tier: "DEEP",
    options: ["Corporation", "Partnership", "Sole proprietor", "Other", "Individual"],
  },
  { id: "entity.jurisdiction", panel: "I", type: "text", tier: "DEEP" },
  {
    id: "entity.registration_number",
    panel: "I",
    type: "identifier-with-verification-class",
    tier: "DEEP",
    sensitive: true,
  },
  {
    id: "identity.lei",
    panel: "I",
    type: "identifier-with-verification-class",
    tier: "DEEP",
    sensitive: true,
  },
  {
    id: "identity.duns",
    panel: "I",
    type: "identifier-with-verification-class",
    tier: "DEEP",
    sensitive: true,
  },
  { id: "entity.registered_address", panel: "I", type: "text", tier: "DEEP" },
  { id: "entity.accountable_human", panel: "I", type: "text", tier: "DEEP" },
  {
    id: "entity.human_contact",
    panel: "I",
    type: "contact",
    tier: "DEEP",
  },
  {
    id: "entity.business_license",
    panel: "I",
    type: "identifier-with-verification-class",
    tier: "DEEP",
    sensitive: true,
  },
  {
    id: "rights.chain_of_title_hash",
    panel: "I",
    type: "identifier-with-verification-class",
    tier: "DEEP",
  },
  {
    id: "content.editorial_policy_hash",
    panel: "I",
    type: "identifier-with-verification-class",
    tier: "DEEP",
  },
  {
    id: "content.corrections_log",
    panel: "I",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "rights.ip_disputes",
    panel: "I",
    type: "enum",
    tier: "DEEP",
    options: ["None declared", "Listed"],
  },
  {
    id: "access.identity_requirement",
    panel: "II",
    type: "enum",
    tier: "DEEP",
    options: ["None", "Declared identity", "Verified identity"],
  },
  {
    id: "access.geographic_restrictions",
    panel: "II",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "access.approval_sla",
    panel: "II",
    type: "metric-with-as-of-date",
    tier: "DEEP",
    unit: "days",
  },
  {
    id: "access.sanctions_screening",
    panel: "II",
    type: "enum",
    tier: "DEEP",
    options: ["Performed", "Not performed", "Not applicable"],
  },
  {
    id: "exit.notice_period_days",
    panel: "III",
    type: "metric-with-as-of-date",
    tier: "DEEP",
    unit: "days",
  },
  {
    id: "change.material_definition",
    panel: "V",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "change.notice_period_days",
    panel: "V",
    type: "metric-with-as-of-date",
    tier: "DEEP",
    unit: "days",
  },
  {
    id: "change.changelog_url",
    panel: "V",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "support.response_sla",
    panel: "VI",
    type: "metric-with-as-of-date",
    tier: "DEEP",
    unit: "hours",
  },
  {
    id: "support.coverage_hours",
    panel: "VI",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "support.secondary_contact",
    panel: "VI",
    type: "contact",
    tier: "DEEP",
  },
  {
    id: "support.status_page_url",
    panel: "VI",
    type: "text",
    tier: "DEEP",
  },
] as const;

export const FIXED_ATTESTATIONS: readonly FixedAttestation[] = [
  {
    id: "prior_records",
    panel: "III",
    statement:
      "Past receipts remain verifiable. Withdrawal is forward-only and never rewrites history.",
  },
  {
    id: "versioning",
    panel: "V",
    statement:
      "A rule change requires a new explicit version and notice through the stated method.",
  },
  {
    id: "failure_behavior",
    panel: "VI",
    statement:
      "On failure, reveal governing rules, name the failed check and human contact, and do not serve or charge.",
  },
] as const;

export const WORKSHEET_MANIFEST = {
  version: WORKSHEET_VERSION,
  questions: QUESTION_SPINE,
  fields: CORE_FIELDS,
  fixed_attestations: FIXED_ATTESTATIONS,
} as const;

export const CORE_FIELD_BY_ID = new Map(
  CORE_FIELDS.map((field) => [field.id, field] as const),
);

export const CORE_FIELD_IDS = new Set(CORE_FIELDS.map((field) => field.id));

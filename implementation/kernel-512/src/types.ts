import type { FieldState, FieldType, VerificationClass } from "./schema";
import type { CHECK_EVALUATION_CLASSES, CHECK_VERSIONS } from "./checks";

export type IdentifierAnswer = {
  identifier?: string;
  verification_class: VerificationClass;
  evidence_ref?: string;
  verification_claim?: "verified_without_retention";
};

export type MetricAnswer = {
  value: number;
  unit: string;
  as_of_date: string;
};

export type FieldAnswer =
  string | number | boolean | IdentifierAnswer | MetricAnswer | null;

export type BindField = {
  id: string;
  state: FieldState;
  value: FieldAnswer;
  type?: FieldType;
};

export type TermsReference = {
  uri: string;
  version: string;
  hash: string;
};

export type OnboardingAttestation = {
  consent: boolean;
  consented_at: string;
  screen_version: "00/1";
  evidence_ref: string;
  terms_hash: string;
  terms_retrievable_attested: boolean;
  terms_evidence_ref: string;
};

export type FixedAttestations = {
  prior_records: string;
  versioning: string;
  failure_behavior: string;
};

export type BindRecord = {
  schema: "512.bind-record/1";
  kernel_checksum: string;
  kernel_version: string;
  profile_id: string;
  profile_version: string;
  profile_checksum: string;
  worksheet_version: string;
  worksheet_checksum: string;
  bound_at: string;
  prior_record_hash: string | null;
  fields: BindField[];
  attestations: {
    onboarding: OnboardingAttestation;
    fixed: FixedAttestations;
    change_notice_reference: string;
  };
  terms_references: TermsReference[];
  record_hash: string;
};

export type CheckLiveInputs = {
  prior_record_hash: string | null;
  published_terms_hash: string | null;
  terms_changed: boolean;
  worksheet_changed: boolean;
  prior_record_withdrawn: boolean;
  withdrawal_path_operative: boolean;
  onboarding_was_non_coercive: boolean;
  record_hash_valid: boolean;
  receipt_chain_valid: boolean;
  failure_events: Array<{
    failed_check: string;
    human_contact: string;
    served_or_charged: boolean;
    evidence_ref: string;
  }>;
  withdrawal_evidence_refs: string[];
  chain_evidence_refs: string[];
};

export type CheckReceipt = {
  schema: "512.check-receipt/1";
  kernel_checksum: string;
  check_versions: typeof CHECK_VERSIONS;
  results: Record<keyof typeof CHECK_VERSIONS, boolean>;
  evaluation_classes: typeof CHECK_EVALUATION_CLASSES;
  evidence_refs: Record<keyof typeof CHECK_VERSIONS, string[]>;
  ran_at: string;
  trigger: "event" | "heartbeat" | "on_demand";
  event_name: string | null;
};

export type KernelCheck = (
  record: BindRecord,
  live: CheckLiveInputs,
) => boolean;
export type KernelCheckSet = Record<
  | "check_1"
  | "check_2"
  | "check_3"
  | "check_4"
  | "check_5"
  | "check_6"
  | "check_7",
  KernelCheck
>;

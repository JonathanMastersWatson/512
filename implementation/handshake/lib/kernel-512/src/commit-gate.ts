import { functionSourceForIntegrity, hashCanonical } from "./canonical";
import {
  buildObligationLedgerSourceManifest,
  createObligation,
  assertPositiveDecimal,
  type Obligation,
  type ObligationTransitionEvent,
} from "./obligation-ledger";
import { verifyBindRecordHash } from "./record-hash";
import { CANONICAL_INVARIANTS } from "./schema";
import type { BindRecord } from "./types";

export const GATE_VERSION = "512-commit-gate/1.3.0";
export const GATE_REASON_CODE_VERSION = "512-gate-reason-codes/1.1.0";

export const GATE_REASON_CODES = [
  "ALLOW-ALL-PASS",
  "DENY-NULL-KERNEL-SELF-CHECK",
  "DENY-NULL-NO-DECLARATION",
  "PASS-I-ANTI-FORCE-FRAUD",
  "DENY-I-ANTI-FORCE-FRAUD",
  "PASS-II-VOLUNTARY-CONSENT",
  "DENY-II-VOLUNTARY-CONSENT",
  "PASS-III-WITHDRAWAL",
  "DENY-III-WITHDRAWN",
  "PASS-IV-ACTION-TERMS",
  "DENY-IV-ACTION-TERMS",
  "DENY-IV-PRICING-EVIDENCE",
  "DENY-IV-ARREARS",
  "PASS-V-CHANGE-NOTICE",
  "DENY-V-TERMS-VERSION",
  "DENY-V-CHANGE-NOT-NOTICED",
  "PASS-VI-INPUTS-AVAILABLE",
  "DENY-VI-LIVE-INPUTS-MISSING",
  "PASS-VII-INTEGRITY",
  "DENY-VII-DECLARATION-REFERENCE-MISMATCH",
  "DENY-VII-RECORD-HASH-MISMATCH",
  "DENY-VII-RECEIPT-CHAIN-INVALID",
] as const;

export type GateReasonCode = (typeof GATE_REASON_CODES)[number];

export const GATE_CHECK_VERSIONS = {
  check_1: "1.2.0",
  check_2: "1.2.0",
  check_3: "1.2.0",
  check_4: "1.3.0",
  check_5: "1.2.0",
  check_6: "1.3.0",
  check_7: "1.1.0",
} as const;

export const GATE_CHECK_NAMES = [
  "check_1",
  "check_2",
  "check_3",
  "check_4",
  "check_5",
  "check_6",
  "check_7",
] as const;

export type GateCheckName = (typeof GATE_CHECK_NAMES)[number];
export const GATE_CHECK_REASON_CODES = {
  check_1: {
    pass: "PASS-I-ANTI-FORCE-FRAUD",
    deny: ["DENY-I-ANTI-FORCE-FRAUD"],
  },
  check_2: {
    pass: "PASS-II-VOLUNTARY-CONSENT",
    deny: ["DENY-II-VOLUNTARY-CONSENT"],
  },
  check_3: {
    pass: "PASS-III-WITHDRAWAL",
    deny: ["DENY-III-WITHDRAWN"],
  },
  check_4: {
    pass: "PASS-IV-ACTION-TERMS",
    deny: [
      "DENY-IV-ACTION-TERMS",
      "DENY-IV-PRICING-EVIDENCE",
      "DENY-IV-ARREARS",
    ],
  },
  check_5: {
    pass: "PASS-V-CHANGE-NOTICE",
    deny: ["DENY-V-TERMS-VERSION", "DENY-V-CHANGE-NOT-NOTICED"],
  },
  check_6: {
    pass: "PASS-VI-INPUTS-AVAILABLE",
    deny: ["DENY-VI-LIVE-INPUTS-MISSING"],
  },
  check_7: {
    pass: "PASS-VII-INTEGRITY",
    deny: [
      "DENY-VII-DECLARATION-REFERENCE-MISMATCH",
      "DENY-VII-RECORD-HASH-MISMATCH",
      "DENY-VII-RECEIPT-CHAIN-INVALID",
    ],
  },
} as const satisfies Record<
  GateCheckName,
  { pass: GateReasonCode; deny: readonly GateReasonCode[] }
>;

export const GATE_CHECK_RULES: Record<GateCheckName, number[]> = {
  check_1: [1],
  check_2: [2],
  check_3: [3],
  check_4: [4],
  check_5: [5],
  check_6: [6],
  check_7: [7],
};
export type GateActionType =
  "serve_answer" | "release_dataset" | "execute_transfer" | "custom";
export type GateUpstreamStatus = "verified" | "failed" | "unavailable";
export type GateDecision = "ALLOW" | "DENY";

export type GateActionProposal = {
  schema: "512.action-proposal/2";
  action: {
    type: GateActionType;
    params: Record<string, unknown>;
  };
  actor: {
    declaration_ref: string | null;
    delegation_chain: string[];
    withdrawn: boolean;
  };
  object_descriptor: {
    content_hash: string;
    terms_hash: string;
    policy_hash: string;
    licence_flags: Record<string, unknown>;
    price_ref: string;
    /** Fully priced terms frozen upstream from the marketplace descriptor. */
    priced_terms?: {
      obligee: string;
      amount: string;
      currency: string;
      due_condition: string;
    } | null;
  };
  live_inputs: {
    evaluated_at: string;
    chest_balance: number | null;
    terms_version_current: string | null;
    consent_terms_version: string | null;
    actor_identity_verified: boolean | null;
    delegation_chain_authentic: boolean | null;
    delegation_chain_resolves: boolean | null;
    coercion_markers_present: boolean | null;
    participation_conditions_satisfied: boolean | null;
    principal_delegation_consent: boolean | null;
    terms_retrievable: boolean | null;
    change_notice_present: boolean | null;
    terms_changed: boolean | null;
    upstream_verification_status: GateUpstreamStatus | null;
    receipt_chain_valid?: boolean | null;
    /** Folded upstream at witness_head; the gate never reads the witness chain. */
    arrears_clear?: boolean | null;
    witness_head?: string | null;
  };
};

export type GateActionProposalInput = Omit<
  GateActionProposal,
  "live_inputs"
> & {
  live_inputs: Omit<
    GateActionProposal["live_inputs"],
    "evaluated_at" | "receipt_chain_valid"
  >;
};

export type GateCheckResult = {
  pass: boolean;
  reason: string;
  reason_code: GateReasonCode;
  version_hash: string;
  governing_rules: number[];
};

export type GateDecisionReceipt = {
  schema: "512.gate-decision/1";
  kernel_checksum: string;
  record_hash: string | null;
  action_summary_hash: string;
  checks: Partial<Record<GateCheckName, GateCheckResult>>;
  decision: GateDecision;
  reason_code: GateReasonCode;
  failed_checks: string[];
  evaluated_at: string;
  gate_version: string;
  honest_null: boolean;
  honest_null_reason: string | null;
  human_contact: string | null;
  failed_self_check: string | null;
  action_executed: false;
  charge_created: false;
};

export type GateEvaluation = {
  decision: GateDecision;
  checks: GateDecisionReceipt["checks"];
  receipt: GateDecisionReceipt;
  artifact: GateArtifact;
};

export type GateEvaluationCore = {
  schema: "512.gate-evaluation-core/1";
  gate_version: typeof GATE_VERSION;
  reason_code_version: typeof GATE_REASON_CODE_VERSION;
  kernel_checksum: string;
  declaration: {
    record_hash: string | null;
    evaluated_content_hash: string | null;
  };
  evidence: GateActionProposal;
  decision: GateDecision;
  reason_code: GateReasonCode;
  checks: GateDecisionReceipt["checks"];
};

export type GateArtifact = {
  schema: "512.gate-artifact/1";
  evaluation_core: GateEvaluationCore;
  evaluation_core_hash: string;
  obligation: Obligation | null;
  artifact_hash: string;
};

export type GateCheckOutcome = {
  pass: boolean;
  reason: string;
};

export type GateCheck = (
  record: BindRecord,
  proposal: GateActionProposal,
) => GateCheckOutcome | Promise<GateCheckOutcome>;

export type GateCheckSet = Record<GateCheckName, GateCheck>;

export type DraftConstraintField = {
  id: string;
  panel: string;
  state: "default" | "explicit" | "declared";
  value: unknown;
  valid?: boolean;
  verificationClass?: string;
  asOfDate?: string;
};

export type DraftConstraintInput = {
  mode: "draft";
  fields: DraftConstraintField[];
  consent: boolean;
  termsRetrievable: boolean;
  integrityVerified: boolean;
};

export type GateConstraintInput = {
  mode: "gate";
  record: BindRecord;
  proposal: GateActionProposal;
};

export type SharedConstraintInput = DraftConstraintInput | GateConstraintInput;

export type DraftRuleOutcome = {
  status: "satisfied" | "not-yet-satisfied" | "unavailable";
  summary: string;
  reasons: string[];
};

export type DraftConstraintOutcome = {
  mode: "draft";
  ruleResults: Partial<Record<number, DraftRuleOutcome>>;
};

export type GateConstraintOutcome = {
  mode: "gate";
  pass: boolean;
  reason: string;
};

export type SharedConstraintOutcome =
  DraftConstraintOutcome | GateConstraintOutcome;

export type SharedConstraintCheck = (
  input: SharedConstraintInput,
) => SharedConstraintOutcome | Promise<SharedConstraintOutcome>;

export type SharedConstraintCheckSet = Record<
  GateCheckName,
  SharedConstraintCheck
>;

export type GateDemoScenario =
  | "clean_execution"
  | "tampered_record"
  | "stale_consent"
  | "withdrawn_actor"
  | "no_bound_declaration";

export type GateCoreOptions = {
  kernelChecksum: string;
  checks?: GateCheckSet;
  failedSelfCheck?: string | null;
  humanContactFallback?: string | null;
};

function fieldValue(record: BindRecord, id: string): unknown {
  return record.fields.find((field) => field.id === id)?.value;
}

function fieldText(record: BindRecord, id: string): string | null {
  const value = fieldValue(record, id);
  if (typeof value === "string") return value;
  if (
    typeof value === "object" &&
    value !== null &&
    "identifier" in value &&
    typeof value.identifier === "string"
  ) {
    return value.identifier;
  }
  return null;
}

function passed(reason: string): GateCheckOutcome {
  return { pass: true, reason };
}

function failed(reason: string): GateCheckOutcome {
  return { pass: false, reason };
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isSha256(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
}

function hasPricedTerms(proposal: GateActionProposal): boolean {
  return proposal.object_descriptor.priced_terms != null;
}

function isValidPricedTerms(
  value: unknown,
): value is NonNullable<
  GateActionProposal["object_descriptor"]["priced_terms"]
> {
  if (
    !value ||
    typeof value !== "object" ||
    !("obligee" in value) ||
    !("amount" in value) ||
    !("currency" in value) ||
    !("due_condition" in value)
  ) {
    return false;
  }
  const terms = value as Record<string, unknown>;
  if (
    !nonEmptyString(terms.obligee) ||
    typeof terms.amount !== "string" ||
    typeof terms.currency !== "string" ||
    !/^[A-Z]{3}$/.test(terms.currency) ||
    !nonEmptyString(terms.due_condition)
  ) {
    return false;
  }
  try {
    assertPositiveDecimal(terms.amount);
    return true;
  } catch {
    return false;
  }
}

function missingHumanReviewInputs(
  record: BindRecord,
  proposal: GateActionProposal,
): string[] {
  const live = proposal.live_inputs;
  const missing: string[] = [];
  if (
    live.upstream_verification_status !== "verified" &&
    live.upstream_verification_status !== "failed" &&
    live.upstream_verification_status !== "unavailable"
  ) {
    missing.push("upstream verification status");
  }
  if (!nonEmptyString(humanContact(record))) missing.push("human contact");
  return missing;
}

function reasonCodeForCheck(
  name: GateCheckName,
  outcome: GateCheckOutcome,
): GateReasonCode {
  const assignedCodes = GATE_CHECK_REASON_CODES[name];
  if (outcome.pass) return assignedCodes.pass;

  const reason = outcome.reason.toLowerCase();
  if (name === "check_3") return "DENY-III-WITHDRAWN";
  if (name === "check_4") {
    if (reason.includes("arrears") || reason.includes("overdue obligation")) {
      return "DENY-IV-ARREARS";
    }
    if (reason.includes("price") || reason.includes("priced")) {
      return "DENY-IV-PRICING-EVIDENCE";
    }
    return "DENY-IV-ACTION-TERMS";
  }
  if (name === "check_5") {
    return reason.includes("notice")
      ? "DENY-V-CHANGE-NOT-NOTICED"
      : "DENY-V-TERMS-VERSION";
  }
  if (name === "check_6") return "DENY-VI-LIVE-INPUTS-MISSING";
  if (name === "check_7") {
    if (reason.includes("record hash")) return "DENY-VII-RECORD-HASH-MISMATCH";
    if (reason.includes("declaration reference")) {
      return "DENY-VII-DECLARATION-REFERENCE-MISMATCH";
    }
    return "DENY-VII-RECEIPT-CHAIN-INVALID";
  }
  return assignedCodes.deny[0];
}

function humanContact(record: BindRecord): string | null {
  const contact = fieldText(record, "escalation_contact");
  return contact?.trim() || null;
}

function gateCheck_1(
  _record: BindRecord,
  proposal: GateActionProposal,
): GateCheckOutcome {
  const chain = proposal.actor?.delegation_chain;
  if (
    !Array.isArray(chain) ||
    chain.length < 1 ||
    chain.some((link) => !nonEmptyString(link)) ||
    new Set(chain).size !== chain.length
  ) {
    return failed(
      "The delegation chain is missing, incomplete, or duplicated.",
    );
  }
  if (proposal.live_inputs.actor_identity_verified !== true) {
    return failed("The actor identity is unverified or does not match.");
  }
  if (proposal.live_inputs.delegation_chain_authentic !== true) {
    return failed(
      "The delegation chain is not authenticated; forgery or authority laundering could not be excluded.",
    );
  }
  if (proposal.live_inputs.delegation_chain_resolves !== true) {
    return failed("One or more delegation links did not resolve.");
  }
  if (proposal.live_inputs.coercion_markers_present !== false) {
    return failed("A coercion marker is present or its status is unknown.");
  }
  return passed(
    "The actor and delegation chain are authenticated, the chain resolves, and no coercion marker is present.",
  );
}

function gateCheck_2(
  record: BindRecord,
  proposal: GateActionProposal,
): GateCheckOutcome {
  const consent = record.attestations?.onboarding;
  if (
    consent?.consent !== true ||
    consent.screen_version !== "00/1" ||
    !nonEmptyString(consent.evidence_ref)
  ) {
    return failed(
      "The bound record does not contain a valid explicit consent attestation.",
    );
  }
  if (proposal.live_inputs.participation_conditions_satisfied !== true) {
    return failed(
      "The actor has not been confirmed as satisfying the declared participation conditions.",
    );
  }
  if (proposal.live_inputs.principal_delegation_consent !== true) {
    return failed(
      "Explicit consent from the delegation principal is missing or unverified.",
    );
  }
  return passed("Explicit consent and participation conditions are recorded.");
}

function gateCheck_3(
  _record: BindRecord,
  proposal: GateActionProposal,
): GateCheckOutcome {
  if (proposal.actor.withdrawn !== false) {
    return failed("The actor is withdrawn; withdrawal stops new actions.");
  }
  return passed("The actor has not withdrawn from this action.");
}

function gateCheck_4(
  record: BindRecord,
  proposal: GateActionProposal,
): GateCheckOutcome {
  const boundHash = record.terms_references[0]?.hash;
  const boundClass = fieldText(record, "terms.counterparty_class");
  const boundEquality = fieldText(record, "terms.equality");
  const flags = proposal.object_descriptor.licence_flags;
  const descriptorClass = flags.counterparty_class;
  const descriptorEquality = flags.terms_equality;
  const permittedActions = flags.permitted_actions;

  if (proposal.live_inputs.terms_retrievable !== true) {
    return failed("The referenced terms are not confirmed retrievable.");
  }
  if (
    !isSha256(boundHash) ||
    proposal.object_descriptor.terms_hash !== boundHash
  ) {
    return failed(
      "The published terms hash does not match the bound terms hash.",
    );
  }
  if (
    !isSha256(proposal.object_descriptor.content_hash) ||
    !isSha256(proposal.object_descriptor.policy_hash)
  ) {
    return failed("The content or policy hash is missing or invalid.");
  }
  if (!nonEmptyString(boundClass) || descriptorClass !== boundClass) {
    return failed(
      "The action's counterparty class does not match the bound terms.",
    );
  }
  if (!nonEmptyString(boundEquality) || descriptorEquality !== boundEquality) {
    return failed("The action's equality rule does not match the bound terms.");
  }
  if (
    !Array.isArray(permittedActions) ||
    !permittedActions.includes(proposal.action.type)
  ) {
    return failed(
      "The action type is not included in the descriptor's permitted actions.",
    );
  }

  if (proposal.action.type === "execute_transfer") {
    const amount = proposal.action.params.amount;
    const balance = proposal.live_inputs.chest_balance;
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
      return failed("A transfer requires a positive, finite amount.");
    }
    if (
      typeof balance !== "number" ||
      !Number.isFinite(balance) ||
      balance < amount
    ) {
      return failed(
        "The simulated chest balance is insufficient for this transfer.",
      );
    }
  }

  if (hasPricedTerms(proposal)) {
    if (
      !isValidPricedTerms(proposal.object_descriptor.priced_terms) ||
      !nonEmptyString(proposal.object_descriptor.price_ref)
    ) {
      return failed(
        "A priced action requires a complete, frozen marketplace price snapshot.",
      );
    }
    if (
      proposal.live_inputs.arrears_clear !== true ||
      !isSha256(proposal.live_inputs.witness_head)
    ) {
      return failed(
        "The arrears witness-chain fold is unavailable, lacks a valid head, or reports an overdue obligation.",
      );
    }
  }

  return passed(
    "The action matches the bound terms, descriptor, and available simulated balance.",
  );
}

function gateCheck_5(
  record: BindRecord,
  proposal: GateActionProposal,
): GateCheckOutcome {
  const live = proposal.live_inputs;
  const currentVersion = live.terms_version_current;
  const consentVersion = live.consent_terms_version;
  const boundVersion = record.terms_references[0]?.version;
  if (
    !nonEmptyString(currentVersion) ||
    !nonEmptyString(consentVersion) ||
    !nonEmptyString(boundVersion) ||
    typeof live.terms_changed !== "boolean"
  ) {
    return failed(
      "A required current, consented, or bound terms version is missing; version consistency cannot be confirmed.",
    );
  }
  if (live.terms_changed === true) {
    if (live.change_notice_present !== true) {
      return failed("A terms change has no confirmed version notice.");
    }
    if (currentVersion === boundVersion) {
      return failed("A reported terms change has no new version.");
    }
  }
  if (
    currentVersion !== boundVersion ||
    consentVersion !== boundVersion ||
    currentVersion !== consentVersion
  ) {
    return failed(
      "The current or consented terms version does not match the bound record.",
    );
  }
  return passed(
    "The current and consented terms versions match the bound record.",
  );
}

function gateCheck_6(
  record: BindRecord,
  proposal: GateActionProposal,
): GateCheckOutcome {
  const missing = missingHumanReviewInputs(record, proposal);
  if (missing.length > 0) {
    return failed(
      `Missing live input: ${missing.join(", ")}. Human review is required.`,
    );
  }
  if (proposal.live_inputs.upstream_verification_status !== "verified") {
    return failed(
      "Upstream verification failed or is unavailable; human review is required.",
    );
  }
  return passed(
    "A bound human contact is recorded and upstream verification passed.",
  );
}

async function gateCheck_7(
  record: BindRecord,
  proposal: GateActionProposal,
): Promise<GateCheckOutcome> {
  if (proposal.actor.declaration_ref !== record.record_hash) {
    return failed(
      "The actor's declaration reference does not match the record hash.",
    );
  }
  if (!(await verifyBindRecordHash(record))) {
    return failed("The bound record hash does not recompute.");
  }
  if (proposal.live_inputs.receipt_chain_valid !== true) {
    return failed("The CVS receipt chain is invalid or could not be verified.");
  }
  return passed(
    "The bound record hash recomputes and the CVS receipt chain verifies.",
  );
}

function draftField(
  input: DraftConstraintInput,
  id: string,
): DraftConstraintField | undefined {
  return input.fields.find((field) => field.id === id);
}

function draftFieldHasValue(field: DraftConstraintField | undefined): boolean {
  if (!field || field.state !== "declared" || field.valid === false)
    return false;
  if (typeof field.value === "string") return field.value.trim().length > 0;
  if (typeof field.value === "number") return Number.isFinite(field.value);
  if (typeof field.value === "boolean") return true;
  return field.value !== null && field.value !== undefined;
}

function draftFieldAnswered(field: DraftConstraintField): boolean {
  return field.state === "explicit" || draftFieldHasValue(field);
}

function draftPanelIssues(
  input: DraftConstraintInput,
  panel: string,
): string[] {
  return input.fields
    .filter((field) => field.panel === panel && !draftFieldAnswered(field))
    .map((field) => field.id);
}

function draftRequiredIssues(
  input: DraftConstraintInput,
  ids: string[],
): string[] {
  return ids.filter((id) => !draftFieldHasValue(draftField(input, id)));
}

function draftHasHttpUrl(field: DraftConstraintField | undefined): boolean {
  if (!draftFieldHasValue(field) || typeof field?.value !== "string") {
    return false;
  }
  try {
    const parsed = new URL(field.value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function draftHasPositiveMetric(
  field: DraftConstraintField | undefined,
): boolean {
  return Boolean(
    draftFieldHasValue(field) &&
    Number(field?.value) > 0 &&
    field?.asOfDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(field.asOfDate),
  );
}

function draftTermsIssues(
  input: DraftConstraintInput,
  includeEquality: boolean,
  requireRetrievable = true,
): string[] {
  const issues = draftRequiredIssues(input, [
    "terms.reference_uri",
    "terms.version",
    "terms.hash",
    ...(includeEquality ? ["terms.counterparty_class", "terms.equality"] : []),
  ]);
  if (!draftHasHttpUrl(draftField(input, "terms.reference_uri"))) {
    issues.push("terms.reference_uri");
  }
  const hash = draftField(input, "terms.hash");
  if (
    !draftFieldHasValue(hash) ||
    !isSha256(String(hash?.value ?? "")) ||
    !hash?.verificationClass
  ) {
    issues.push("terms.hash");
  }
  if (draftPanelIssues(input, "IV").length) {
    issues.push(...draftPanelIssues(input, "IV"));
  }
  if (requireRetrievable && input.termsRetrievable !== true) {
    issues.push("terms.reference_uri");
  }
  return [...new Set(issues)];
}

function draftChangeNoticeIssues(input: DraftConstraintInput): string[] {
  const requiredIds = [
    "change.notice_method",
    "change.material_definition",
    "change.notice_period_days",
    "change.changelog_url",
  ];
  const issues = draftRequiredIssues(input, requiredIds);
  if (!draftHasPositiveMetric(draftField(input, "change.notice_period_days"))) {
    issues.push("change.notice_period_days");
  }
  if (!draftHasHttpUrl(draftField(input, "change.changelog_url"))) {
    issues.push("change.changelog_url");
  }
  if (draftPanelIssues(input, "V").length) {
    issues.push(...draftPanelIssues(input, "V"));
  }
  return [...new Set(issues)];
}

function draftRule(
  satisfied: boolean,
  summary: string,
  reasons: string[] = [],
): DraftRuleOutcome {
  return {
    status: satisfied ? "satisfied" : "not-yet-satisfied",
    summary,
    reasons: [...new Set(reasons)],
  };
}

function unavailableDraftRules(
  input: DraftConstraintInput,
  rules: number[],
): DraftConstraintOutcome | null {
  if (input.integrityVerified) return null;
  return {
    mode: "draft",
    ruleResults: Object.fromEntries(
      rules.map((rule) => [
        rule,
        {
          status: "unavailable" as const,
          summary: "The shared kernel evaluator could not be verified.",
          reasons: ["No draft constraint status is being asserted."],
        },
      ]),
    ),
  };
}

function evaluateDraftCheck1(
  input: DraftConstraintInput,
): DraftConstraintOutcome {
  const unavailable = unavailableDraftRules(input, [1]);
  if (unavailable) return unavailable;

  const accountabilityIssues = draftRequiredIssues(input, [
    "accountable_party",
    "authority_basis",
    "identity_verification",
  ]);
  const accountabilityPanelIssues = draftPanelIssues(input, "I");
  const rule1Issues = [...accountabilityIssues, ...accountabilityPanelIssues];

  return {
    mode: "draft",
    ruleResults: {
      1: draftRule(
        false,
        "Accountability details can be checked in the draft; absence of force or fraud requires live action evidence.",
        [
          ...rule1Issues.map(
            (id) => `${id} must be declared or explicitly declined.`,
          ),
          "A worksheet declaration cannot establish that future actions are free from force or fraud.",
        ],
      ),
    },
  };
}

function evaluateDraftCheck2(
  input: DraftConstraintInput,
): DraftConstraintOutcome {
  const unavailable = unavailableDraftRules(input, [2]);
  if (unavailable) return unavailable;
  const issues = [
    ...draftRequiredIssues(input, ["access"]),
    ...draftPanelIssues(input, "II"),
    ...draftTermsIssues(input, false, false),
  ];
  if (input.consent !== true) issues.push("onboarding consent");
  return {
    mode: "draft",
    ruleResults: {
      2: draftRule(
        issues.length === 0,
        issues.length
          ? "Participation conditions and voluntary terms consent are incomplete."
          : "Participation conditions are recorded and voluntary terms consent is selected.",
        issues.map(
          (id) => `${id} must be completed before consent can be checked.`,
        ),
      ),
    },
  };
}

function evaluateDraftCheck3(
  input: DraftConstraintInput,
): DraftConstraintOutcome {
  const unavailable = unavailableDraftRules(input, [3]);
  if (unavailable) return unavailable;
  const issues = [
    ...draftRequiredIssues(input, ["exit_notice", "counterparty_exit_path"]),
    ...draftPanelIssues(input, "III"),
  ];
  return {
    mode: "draft",
    ruleResults: {
      3: draftRule(
        issues.length === 0,
        issues.length
          ? "The declaration does not yet describe a usable exit path."
          : "The withdrawal signal and exit route are recorded; live operation is checked at the gate.",
        issues.map((id) => `${id} needs a declared value or explicit decline.`),
      ),
    },
  };
}

function evaluateDraftCheck4(
  input: DraftConstraintInput,
): DraftConstraintOutcome {
  const unavailable = unavailableDraftRules(input, [4]);
  if (unavailable) return unavailable;
  const termsIssues = draftTermsIssues(input, true);
  return {
    mode: "draft",
    ruleResults: {
      4: draftRule(
        termsIssues.length === 0,
        termsIssues.length
          ? "Terms cannot yet be checked for readability and equal enforcement."
          : "The terms reference and disclosed equality rule are ready for runtime verification.",
        termsIssues.map((id) => `${id} needs a valid declared value.`),
      ),
    },
  };
}

function evaluateDraftCheck5(
  input: DraftConstraintInput,
): DraftConstraintOutcome {
  const unavailable = unavailableDraftRules(input, [5]);
  if (unavailable) return unavailable;
  const issues = draftChangeNoticeIssues(input);
  return {
    mode: "draft",
    ruleResults: {
      5: draftRule(
        issues.length === 0,
        issues.length
          ? "A hidden or unilateral rule change cannot be ruled out from this draft."
          : "The declared notice process is complete; future changes still require runtime notice.",
        issues.map((id) => `${id} needs a valid declared value.`),
      ),
    },
  };
}

function evaluateDraftCheck6(
  input: DraftConstraintInput,
): DraftConstraintOutcome {
  const unavailable = unavailableDraftRules(input, [6]);
  if (unavailable) return unavailable;
  const issues = [
    ...draftRequiredIssues(input, [
      "escalation_contact",
      "support.response_sla",
    ]),
    ...draftPanelIssues(input, "VI"),
  ];
  if (!draftHasPositiveMetric(draftField(input, "support.response_sla"))) {
    issues.push("support.response_sla");
  }
  return {
    mode: "draft",
    ruleResults: {
      6: draftRule(
        issues.length === 0,
        issues.length
          ? "A human contact or valid response time is missing."
          : "A human contact and response time are recorded; live failures still require human review.",
        issues.map((id) => `${id} needs a valid declared value.`),
      ),
    },
  };
}

function evaluateDraftCheck7(
  input: DraftConstraintInput,
): DraftConstraintOutcome {
  const unavailable = unavailableDraftRules(input, [7]);
  if (unavailable) return unavailable;
  const fieldIssues = input.fields
    .filter((field) => !draftFieldAnswered(field))
    .map((field) => field.id);
  const termsIssues = draftTermsIssues(input, false, false);
  const issues = [...new Set([...fieldIssues, ...termsIssues])];
  return {
    mode: "draft",
    ruleResults: {
      7: draftRule(
        issues.length === 0,
        issues.length
          ? "Every active field and the complete terms reference must be addressed before binding readiness can pass."
          : "Every active field is declared or explicitly declined, and the terms reference is complete.",
        issues.map((id) => `${id} must be completed or explicitly declined.`),
      ),
    },
  };
}

export const CONSTRAINT_CHECKS: SharedConstraintCheckSet = {
  check_1: (input) =>
    input.mode === "draft"
      ? evaluateDraftCheck1(input)
      : { mode: "gate", ...gateCheck_1(input.record, input.proposal) },
  check_2: (input) =>
    input.mode === "draft"
      ? evaluateDraftCheck2(input)
      : { mode: "gate", ...gateCheck_2(input.record, input.proposal) },
  check_3: (input) =>
    input.mode === "draft"
      ? evaluateDraftCheck3(input)
      : { mode: "gate", ...gateCheck_3(input.record, input.proposal) },
  check_4: (input) =>
    input.mode === "draft"
      ? evaluateDraftCheck4(input)
      : { mode: "gate", ...gateCheck_4(input.record, input.proposal) },
  check_5: (input) =>
    input.mode === "draft"
      ? evaluateDraftCheck5(input)
      : { mode: "gate", ...gateCheck_5(input.record, input.proposal) },
  check_6: (input) =>
    input.mode === "draft"
      ? evaluateDraftCheck6(input)
      : { mode: "gate", ...gateCheck_6(input.record, input.proposal) },
  check_7: async (input) =>
    input.mode === "draft"
      ? evaluateDraftCheck7(input)
      : { mode: "gate", ...(await gateCheck_7(input.record, input.proposal)) },
};

async function gateCheckAdapter(
  name: GateCheckName,
  record: BindRecord,
  proposal: GateActionProposal,
): Promise<GateCheckOutcome> {
  const outcome = await CONSTRAINT_CHECKS[name]({
    mode: "gate",
    record,
    proposal,
  });
  if (outcome.mode !== "gate") {
    throw new Error(
      `The shared ${name} check returned a draft result in gate mode.`,
    );
  }
  return { pass: outcome.pass, reason: outcome.reason };
}

export const GATE_CHECKS: GateCheckSet = {
  check_1: (record, proposal) => gateCheckAdapter("check_1", record, proposal),
  check_2: (record, proposal) => gateCheckAdapter("check_2", record, proposal),
  check_3: (record, proposal) => gateCheckAdapter("check_3", record, proposal),
  check_4: (record, proposal) => gateCheckAdapter("check_4", record, proposal),
  check_5: (record, proposal) => gateCheckAdapter("check_5", record, proposal),
  check_6: (record, proposal) => gateCheckAdapter("check_6", record, proposal),
  check_7: (record, proposal) => gateCheckAdapter("check_7", record, proposal),
};

function actionSummary(proposal: GateActionProposal) {
  return {
    action: proposal.action,
    actor: proposal.actor,
    object_descriptor: proposal.object_descriptor,
  };
}

async function declarationDigest(record: BindRecord | null) {
  if (!record) {
    return { record_hash: null, evaluated_content_hash: null };
  }
  const { record_hash, ...evaluatedContent } = record;
  return {
    record_hash,
    evaluated_content_hash: await hashCanonical(evaluatedContent),
  };
}

async function buildGateArtifact(
  proposal: GateActionProposal,
  record: BindRecord | null,
  receipt: GateDecisionReceipt,
): Promise<GateArtifact> {
  const evaluation_core: GateEvaluationCore = {
    schema: "512.gate-evaluation-core/1",
    gate_version: GATE_VERSION,
    reason_code_version: GATE_REASON_CODE_VERSION,
    kernel_checksum: receipt.kernel_checksum,
    declaration: await declarationDigest(record),
    evidence: proposal,
    decision: receipt.decision,
    reason_code: receipt.reason_code,
    checks: receipt.checks,
  };
  const evaluation_core_hash = await hashCanonical(evaluation_core);
  let obligation: Obligation | null = null;

  if (receipt.decision === "ALLOW" && hasPricedTerms(proposal)) {
    const terms = proposal.object_descriptor.priced_terms;
    const principal = proposal.actor.delegation_chain[0];
    if (
      !isValidPricedTerms(terms) ||
      !nonEmptyString(principal) ||
      !nonEmptyString(proposal.live_inputs.terms_version_current)
    ) {
      throw new Error(
        "An allowed priced action is missing frozen obligation terms.",
      );
    }
    obligation = await createObligation({
      obligor: principal,
      obligee: terms.obligee,
      amount: terms.amount,
      currency: terms.currency,
      terms_ref: {
        version: proposal.live_inputs.terms_version_current,
        sha256: proposal.object_descriptor.terms_hash,
      },
      evidence_ref: evaluation_core_hash,
      due_condition: terms.due_condition,
    });
  }

  const artifactContent = {
    schema: "512.gate-artifact/1" as const,
    evaluation_core,
    evaluation_core_hash,
    obligation,
  };
  return {
    ...artifactContent,
    artifact_hash: await hashCanonical(artifactContent),
  };
}

export async function verifyGateArtifactHashes(
  artifact: GateArtifact,
): Promise<boolean> {
  if (
    !artifact ||
    artifact.schema !== "512.gate-artifact/1" ||
    (await hashCanonical(artifact.evaluation_core)) !==
      artifact.evaluation_core_hash
  ) {
    return false;
  }
  const { artifact_hash, ...content } = artifact;
  if ((await hashCanonical(content)) !== artifact_hash) return false;
  if (!artifact.obligation) return true;
  const { obligation_id, ...obligationContent } = artifact.obligation;
  return (
    artifact.obligation.evidence_ref === artifact.evaluation_core_hash &&
    (await hashCanonical(obligationContent)) === obligation_id
  );
}

async function completeGateEvaluation(
  proposal: GateActionProposal,
  record: BindRecord | null,
  receipt: GateDecisionReceipt,
): Promise<GateEvaluation> {
  return {
    decision: receipt.decision,
    checks: receipt.checks,
    receipt,
    artifact: await buildGateArtifact(proposal, record, receipt),
  };
}

async function checkVersionHash(
  name: GateCheckName,
  checks: GateCheckSet,
): Promise<string> {
  if (checks[name] === GATE_CHECKS[name]) {
    return getConstraintCheckVersionHash(name);
  }
  return hashCanonical({
    name,
    version: GATE_CHECK_VERSIONS[name],
    source: functionSourceForIntegrity(checks[name]),
  });
}

export async function getConstraintCheckVersionHash(
  name: GateCheckName,
): Promise<string> {
  return hashCanonical({
    name,
    version: GATE_CHECK_VERSIONS[name],
    source: functionSourceForIntegrity(CONSTRAINT_CHECKS[name]),
  });
}

export function tamperBoundRecordForDemo(record: BindRecord): BindRecord {
  const firstCharacter = record.profile_version.charCodeAt(0);
  const changedCharacter = String.fromCharCode(firstCharacter ^ 1);
  return {
    ...record,
    profile_version: `${changedCharacter}${record.profile_version.slice(1)}`,
  };
}

export async function evaluateCommitGateCore(
  proposal: GateActionProposal,
  record: BindRecord | null,
  options: GateCoreOptions,
): Promise<GateEvaluation> {
  const summaryHash = await hashCanonical(actionSummary(proposal));
  const effectiveRecordHash = record?.record_hash ?? null;
  const contact =
    (record ? humanContact(record) : null) ??
    options.humanContactFallback?.trim() ??
    null;
  const baseReceipt = {
    schema: "512.gate-decision/1" as const,
    kernel_checksum: options.kernelChecksum,
    record_hash: effectiveRecordHash,
    action_summary_hash: summaryHash,
    checks: {},
    evaluated_at: proposal.live_inputs.evaluated_at,
    gate_version: GATE_VERSION,
    human_contact: contact,
    action_executed: false as const,
    charge_created: false as const,
  };

  if (options.failedSelfCheck) {
    const reason = `Kernel self-check failed: ${options.failedSelfCheck}. No checks were evaluated.`;
    const receipt: GateDecisionReceipt = {
      ...baseReceipt,
      decision: "DENY",
      reason_code: "DENY-NULL-KERNEL-SELF-CHECK",
      failed_checks: ["self_check"],
      honest_null: true,
      honest_null_reason: reason,
      failed_self_check: options.failedSelfCheck,
    };
    return completeGateEvaluation(proposal, record, receipt);
  }

  if (!record) {
    const reason = "no bound declaration; nothing to evaluate";
    const receipt: GateDecisionReceipt = {
      ...baseReceipt,
      record_hash: null,
      decision: "DENY",
      reason_code: "DENY-NULL-NO-DECLARATION",
      failed_checks: [],
      honest_null: true,
      honest_null_reason: reason,
      failed_self_check: null,
    };
    return completeGateEvaluation(proposal, record, receipt);
  }

  const checks = options.checks ?? GATE_CHECKS;
  const results: Partial<Record<GateCheckName, GateCheckResult>> = {};
  for (const name of GATE_CHECK_NAMES) {
    let outcome: GateCheckOutcome;
    try {
      outcome = await checks[name](record, proposal);
    } catch {
      outcome = failed(
        "This check could not be evaluated; the gate fails open.",
      );
    }
    results[name] = {
      ...outcome,
      reason_code: reasonCodeForCheck(name, outcome),
      version_hash: await checkVersionHash(name, checks),
      governing_rules: [...GATE_CHECK_RULES[name]],
    };
  }

  const failedChecks = GATE_CHECK_NAMES.filter(
    (name) => results[name]?.pass !== true,
  );
  const decision: GateDecision = failedChecks.length === 0 ? "ALLOW" : "DENY";
  const reason =
    decision === "DENY"
      ? "One or more checks failed. Nothing was served, executed, or charged."
      : null;
  const receipt: GateDecisionReceipt = {
    ...baseReceipt,
    checks: results,
    decision,
    reason_code:
      failedChecks.length === 0
        ? "ALLOW-ALL-PASS"
        : (results[failedChecks[0]]?.reason_code ??
          "DENY-VI-LIVE-INPUTS-MISSING"),
    failed_checks: [...failedChecks],
    honest_null: decision === "DENY",
    honest_null_reason: reason,
    failed_self_check: null,
  };
  return completeGateEvaluation(proposal, record, receipt);
}

export function buildGateSourceManifest(checks: GateCheckSet = GATE_CHECKS) {
  return {
    gate_version: GATE_VERSION,
    reason_code_version: GATE_REASON_CODE_VERSION,
    reason_codes: GATE_REASON_CODES,
    check_reason_codes: GATE_CHECK_REASON_CODES,
    check_versions: GATE_CHECK_VERSIONS,
    governing_rules: GATE_CHECK_RULES,
    obligation_ledger: buildObligationLedgerSourceManifest(),
    shared_check_registry: {
      checks: Object.fromEntries(
        GATE_CHECK_NAMES.map((name) => [
          name,
          {
            version: GATE_CHECK_VERSIONS[name],
            source: functionSourceForIntegrity(CONSTRAINT_CHECKS[name]),
          },
        ]),
      ),
    },
    checks: Object.fromEntries(
      GATE_CHECK_NAMES.map((name) => [
        name,
        {
          version: GATE_CHECK_VERSIONS[name],
          source: functionSourceForIntegrity(checks[name]),
        },
      ]),
    ),
    support_sources: {
      fieldValue: functionSourceForIntegrity(fieldValue),
      fieldText: functionSourceForIntegrity(fieldText),
      passed: functionSourceForIntegrity(passed),
      failed: functionSourceForIntegrity(failed),
      nonEmptyString: functionSourceForIntegrity(nonEmptyString),
      isSha256: functionSourceForIntegrity(isSha256),
      hasPricedTerms: functionSourceForIntegrity(hasPricedTerms),
      isValidPricedTerms: functionSourceForIntegrity(isValidPricedTerms),
      reasonCodeForCheck: functionSourceForIntegrity(reasonCodeForCheck),
      missingHumanReviewInputs: functionSourceForIntegrity(
        missingHumanReviewInputs,
      ),
      gateCheck_1: functionSourceForIntegrity(gateCheck_1),
      gateCheck_2: functionSourceForIntegrity(gateCheck_2),
      gateCheck_3: functionSourceForIntegrity(gateCheck_3),
      gateCheck_4: functionSourceForIntegrity(gateCheck_4),
      gateCheck_5: functionSourceForIntegrity(gateCheck_5),
      gateCheck_6: functionSourceForIntegrity(gateCheck_6),
      gateCheck_7: functionSourceForIntegrity(gateCheck_7),
      gateCheckAdapter: functionSourceForIntegrity(gateCheckAdapter),
      evaluateDraftCheck1: functionSourceForIntegrity(evaluateDraftCheck1),
      evaluateDraftCheck2: functionSourceForIntegrity(evaluateDraftCheck2),
      evaluateDraftCheck3: functionSourceForIntegrity(evaluateDraftCheck3),
      evaluateDraftCheck4: functionSourceForIntegrity(evaluateDraftCheck4),
      evaluateDraftCheck5: functionSourceForIntegrity(evaluateDraftCheck5),
      evaluateDraftCheck6: functionSourceForIntegrity(evaluateDraftCheck6),
      evaluateDraftCheck7: functionSourceForIntegrity(evaluateDraftCheck7),
      draftField: functionSourceForIntegrity(draftField),
      draftFieldHasValue: functionSourceForIntegrity(draftFieldHasValue),
      draftFieldAnswered: functionSourceForIntegrity(draftFieldAnswered),
      draftPanelIssues: functionSourceForIntegrity(draftPanelIssues),
      draftRequiredIssues: functionSourceForIntegrity(draftRequiredIssues),
      draftHasHttpUrl: functionSourceForIntegrity(draftHasHttpUrl),
      draftHasPositiveMetric: functionSourceForIntegrity(
        draftHasPositiveMetric,
      ),
      draftTermsIssues: functionSourceForIntegrity(draftTermsIssues),
      draftChangeNoticeIssues: functionSourceForIntegrity(
        draftChangeNoticeIssues,
      ),
      draftRule: functionSourceForIntegrity(draftRule),
      unavailableDraftRules: functionSourceForIntegrity(unavailableDraftRules),
      humanContact: functionSourceForIntegrity(humanContact),
      actionSummary: functionSourceForIntegrity(actionSummary),
      declarationDigest: functionSourceForIntegrity(declarationDigest),
      buildGateArtifact: functionSourceForIntegrity(buildGateArtifact),
      verifyGateArtifactHashes: functionSourceForIntegrity(
        verifyGateArtifactHashes,
      ),
      completeGateEvaluation: functionSourceForIntegrity(
        completeGateEvaluation,
      ),
      obligationLedgerManifestBuilder: functionSourceForIntegrity(
        buildObligationLedgerSourceManifest,
      ),
      checkVersionHash: functionSourceForIntegrity(checkVersionHash),
      getConstraintCheckVersionHash: functionSourceForIntegrity(
        getConstraintCheckVersionHash,
      ),
      verifyBindRecordHash: functionSourceForIntegrity(verifyBindRecordHash),
      tamperBoundRecordForDemo: functionSourceForIntegrity(
        tamperBoundRecordForDemo,
      ),
      evaluateCommitGateCore: functionSourceForIntegrity(
        evaluateCommitGateCore,
      ),
      manifestBuilder: functionSourceForIntegrity(buildGateSourceManifest),
      invariants: CANONICAL_INVARIANTS,
    },
  };
}

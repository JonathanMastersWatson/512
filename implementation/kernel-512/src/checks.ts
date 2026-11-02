import {
  canonicalJson,
  functionSourceForIntegrity,
  hashCanonical,
} from "./canonical";
import {
  buildGateSourceManifest,
  evaluateCommitGateCore,
  GATE_CHECKS,
  type GateActionProposal,
  type GateCheckSet,
  type GateEvaluation,
} from "./commit-gate";
import { CANONICAL_INVARIANTS, KERNEL_VERSION } from "./schema";
import type {
  BindRecord,
  CheckLiveInputs,
  CheckReceipt,
  KernelCheckSet,
} from "./types";

export const CHECK_VERSIONS = {
  check_1: "1.0.0",
  check_2: "1.0.0",
  check_3: "1.0.0",
  check_4: "1.0.0",
  check_5: "1.0.0",
  check_6: "1.0.0",
  check_7: "1.0.0",
} as const;

export const CHECK_EVALUATION_CLASSES = {
  check_1: "attestation_backed",
  check_2: "machine_evaluable",
  check_3: "attestation_backed",
  check_4: "attestation_backed",
  check_5: "attestation_backed",
  check_6: "machine_evaluable",
  check_7: "machine_evaluable",
} as const;

function bindingFieldValue(record: BindRecord, id: string): unknown {
  return record.fields.find((field) => field.id === id)?.value;
}

export const check_1 = (record: BindRecord, live: CheckLiveInputs): boolean => {
  const consent = record.attestations.onboarding;
  return (
    consent.consent === true &&
    consent.screen_version === "00/1" &&
    consent.evidence_ref.length > 0 &&
    consent.terms_hash.length === 64 &&
    live.onboarding_was_non_coercive === true
  );
};

export const check_2 = (record: BindRecord, live: CheckLiveInputs): boolean => {
  const consentHash = record.attestations.onboarding.terms_hash;
  const currentHashes = record.terms_references.map(
    (reference) => reference.hash,
  );
  return (
    currentHashes.length > 0 &&
    currentHashes.every((hash) => hash === consentHash) &&
    (live.published_terms_hash === null ||
      live.published_terms_hash === consentHash)
  );
};

export const check_3 = (record: BindRecord, live: CheckLiveInputs): boolean => {
  return (
    record.prior_record_hash === live.prior_record_hash &&
    live.withdrawal_path_operative === true &&
    live.prior_record_withdrawn !== true &&
    live.receipt_chain_valid === true
  );
};

export const check_4 = (record: BindRecord, live: CheckLiveInputs): boolean => {
  const consent = record.attestations.onboarding;
  return (
    record.terms_references.length > 0 &&
    record.terms_references.every(
      (reference) =>
        /^https?:\/\//i.test(reference.uri) &&
        /^[a-f0-9]{64}$/i.test(reference.hash) &&
        reference.version.trim().length > 0,
    ) &&
    consent.terms_retrievable_attested === true &&
    consent.terms_evidence_ref.length > 0 &&
    (live.published_terms_hash === null ||
      record.terms_references.every(
        (reference) => reference.hash === live.published_terms_hash,
      ))
  );
};

export const check_5 = (record: BindRecord, live: CheckLiveInputs): boolean => {
  const hasPrior = record.prior_record_hash !== null;
  const linkedToPrior =
    !hasPrior || record.prior_record_hash === live.prior_record_hash;
  const noticeRequired = live.terms_changed || live.worksheet_changed;
  return (
    linkedToPrior &&
    (!noticeRequired ||
      record.attestations.change_notice_reference.trim().length > 0)
  );
};

export const check_6 = (record: BindRecord, live: CheckLiveInputs): boolean => {
  const contact = bindingFieldValue(record, "escalation_contact");
  const hasHumanContact =
    typeof contact === "string" && contact.trim().length > 0;
  return (
    hasHumanContact &&
    live.failure_events.every(
      (event) =>
        event.failed_check.length > 0 &&
        event.human_contact.length > 0 &&
        event.served_or_charged === false,
    )
  );
};

export const check_7 = (
  _record: BindRecord,
  live: CheckLiveInputs,
): boolean => {
  return live.record_hash_valid === true && live.receipt_chain_valid === true;
};

export const KERNEL_CHECKS: KernelCheckSet = {
  check_1,
  check_2,
  check_3,
  check_4,
  check_5,
  check_6,
  check_7,
};

export function buildKernelSourceManifest(
  checks: KernelCheckSet = KERNEL_CHECKS,
  gateChecks: GateCheckSet = GATE_CHECKS,
) {
  const checkSources = Object.fromEntries(
    Object.keys(CHECK_VERSIONS)
      .sort()
      .map((name) => {
        const key = name as keyof KernelCheckSet;
        return [
          name,
          {
            version: CHECK_VERSIONS[key],
            evaluation_class: CHECK_EVALUATION_CLASSES[key],
            source: functionSourceForIntegrity(checks[key]),
          },
        ];
      }),
  );

  return {
    kernel_version: KERNEL_VERSION,
    invariants: CANONICAL_INVARIANTS,
    legacy_bind_checksums: LEGACY_KERNEL_CHECKSUMS,
    canonical_serializer_source: functionSourceForIntegrity(canonicalJson),
    function_source_normalizer: functionSourceForIntegrity(
      functionSourceForIntegrity,
      true,
    ),
    checks: checkSources,
    commit_gate: buildGateSourceManifest(gateChecks),
    commit_gate_evaluator_source:
      functionSourceForIntegrity(evaluateCommitGate),
  };
}

export const LEGACY_KERNEL_CHECKSUMS = [
  "82a76e44db208e20e2f8900770aa8936d5996177833dc2e89346fe962a9e93ac",
  "43a59667034ef61518e4fe7236ab395977ac83cc6ffdffd3d700ef61fc7b314a",
  "9b54f277fb14b109da14d33ec74ab6aa337d0c33535060266b6f3c9dc32bc036",
] as const;

export const KERNEL_CHECKSUM =
  "b80d0c7b0e6c71bfefcfc50ad43979290c2d198c74abd0d652492416e1427cbb";

export const SUPPORTED_KERNEL_CHECKSUMS = [
  KERNEL_CHECKSUM,
  ...LEGACY_KERNEL_CHECKSUMS,
] as const;

export type KernelIntegrityFailure = "kernel_checksum";

export async function computeKernelChecksum(
  checks: KernelCheckSet = KERNEL_CHECKS,
  gateChecks: GateCheckSet = GATE_CHECKS,
): Promise<string> {
  return hashCanonical(buildKernelSourceManifest(checks, gateChecks));
}

export async function verifyKernelIntegrity(
  checks: KernelCheckSet = KERNEL_CHECKS,
  gateChecks: GateCheckSet = GATE_CHECKS,
): Promise<
  | { ok: true; computed: string }
  | {
      ok: false;
      failed_self_check: KernelIntegrityFailure;
      computed: string;
    }
> {
  const computed = await computeKernelChecksum(checks, gateChecks);
  if (computed !== KERNEL_CHECKSUM) {
    return {
      ok: false,
      failed_self_check: "kernel_checksum",
      computed,
    };
  }
  return { ok: true, computed };
}

export async function evaluateCommitGate(
  proposal: GateActionProposal,
  record: BindRecord | null,
  options: {
    gateChecks?: GateCheckSet;
    humanContactFallback?: string | null;
  } = {},
): Promise<GateEvaluation> {
  const gateChecks = options.gateChecks ?? GATE_CHECKS;
  const integrity = await verifyKernelIntegrity(KERNEL_CHECKS, gateChecks);
  return evaluateCommitGateCore(proposal, record, {
    kernelChecksum: KERNEL_CHECKSUM,
    checks: gateChecks,
    failedSelfCheck: integrity.ok ? null : integrity.failed_self_check,
    humanContactFallback: options.humanContactFallback,
  });
}

export type KernelVerificationResult = {
  attestation: { record_hash: string; kernel_checksum: string } | null;
  failed_self_check: string | null;
  checks_evaluated: boolean;
  check_receipt: CheckReceipt | null;
};

export async function runKernelChecks(
  record: BindRecord,
  live: CheckLiveInputs,
  options: {
    checks?: KernelCheckSet;
    ran_at?: string;
    trigger?: "event" | "heartbeat" | "on_demand";
    event_name?: string | null;
  } = {},
): Promise<KernelVerificationResult> {
  const checks = options.checks ?? KERNEL_CHECKS;
  const integrity = await verifyKernelIntegrity(checks);
  if (!integrity.ok) {
    return {
      attestation: null,
      failed_self_check: integrity.failed_self_check,
      checks_evaluated: false,
      check_receipt: null,
    };
  }

  const checkNames = Object.keys(CHECK_VERSIONS) as (keyof KernelCheckSet)[];
  const results = Object.fromEntries(
    checkNames.map((name) => [name, checks[name](record, live)]),
  ) as Record<keyof KernelCheckSet, boolean>;
  const evidenceRefs = {
    check_1: [record.attestations.onboarding.evidence_ref],
    check_2: record.terms_references.map((reference) => reference.uri),
    check_3: live.withdrawal_evidence_refs,
    check_4: record.terms_references.map((reference) => reference.uri),
    check_5: record.attestations.change_notice_reference
      ? [record.attestations.change_notice_reference]
      : [],
    check_6: live.failure_events.map((event) => event.evidence_ref),
    check_7: live.chain_evidence_refs,
  };
  const checkReceipt: CheckReceipt = {
    schema: "512.check-receipt/1",
    kernel_checksum: KERNEL_CHECKSUM,
    check_versions: { ...CHECK_VERSIONS },
    results,
    evaluation_classes: { ...CHECK_EVALUATION_CLASSES },
    evidence_refs: evidenceRefs,
    ran_at: options.ran_at ?? new Date().toISOString(),
    trigger: options.trigger ?? "event",
    event_name: options.event_name ?? null,
  };
  const allPassed = checkNames.every((name) => results[name]);

  return {
    attestation: allPassed
      ? {
          record_hash: record.record_hash,
          kernel_checksum: KERNEL_CHECKSUM,
        }
      : null,
    failed_self_check: null,
    checks_evaluated: true,
    check_receipt: checkReceipt,
  };
}

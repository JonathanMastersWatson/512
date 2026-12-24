import { hashCanonical } from "./canonical";
import {
  evaluateCommitGateCore,
  GATE_CHECKS,
  type GateActionProposal,
  type GateCheckSet,
  type GateEvaluation,
} from "./commit-gate";
import { KERNEL_IDENTITY_HASH, KERNEL_VERSION } from "./schema";
import {
  KERNEL_BUILD_FINGERPRINT,
  SOURCE_FILE_MANIFEST,
} from "./source-manifest";
import { WORKSHEET_CHECKSUM } from "./worksheet";

export { KERNEL_BUILD_FINGERPRINT };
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

/**
 * Kernel integrity manifest — release 1.3.0 measurement.
 *
 * The manifest measures the kernel's source-file BYTES. Each covered
 * file is listed with its byte size and the SHA-256 of its raw bytes,
 * computed from the files on disk by scripts/source-integrity.mjs at
 * release time and carried in ./source-manifest. The kernel build
 * fingerprint is the canonical hash of this manifest object. It is an
 * internal self-check measurement only: since 512-kernel/1.4.1 the
 * hash that identifies the kernel on records and receipts is
 * KERNEL_IDENTITY_HASH (see ./schema), never this fingerprint.
 *
 * Release 1.2.0 measured the runtime source text of the check
 * functions instead; that text changes shape with the transpiler /
 * bundler, so a faithful copy of 1.2.0 measured differently in
 * different environments (see EXPORT-NOTE). Byte measurement is
 * identical in every environment because it never passes through a
 * compiler. The seven checks are still named in the manifest, with
 * their versions and evaluation classes; their source is covered by
 * the byte hash of checks.ts itself.
 */
export function buildKernelSourceManifest() {
  const checkEntries = Object.fromEntries(
    Object.keys(CHECK_VERSIONS)
      .sort()
      .map((name) => {
        const key = name as keyof KernelCheckSet;
        return [
          name,
          {
            version: CHECK_VERSIONS[key],
            evaluation_class: CHECK_EVALUATION_CLASSES[key],
          },
        ];
      }),
  );

  return {
    kernel_version: KERNEL_VERSION,
    measurement: "source-file-bytes",
    files: SOURCE_FILE_MANIFEST.map((file) => ({
      path: file.path,
      bytes: file.bytes,
      sha256: file.sha256,
    })),
    checks: checkEntries,
    legacy_bind_checksums: LEGACY_KERNEL_CHECKSUMS,
  };
}

export const LEGACY_KERNEL_CHECKSUMS = [
  "82a76e44db208e20e2f8900770aa8936d5996177833dc2e89346fe962a9e93ac",
  "43a59667034ef61518e4fe7236ab395977ac83cc6ffdffd3d700ef61fc7b314a",
  "9b54f277fb14b109da14d33ec74ab6aa337d0c33535060266b6f3c9dc32bc036",
  // 512-kernel/1.2.0 — function-source measurement, environment-sensitive.
  // Retained so records bound under 1.2.0 remain verifiable.
  "b80d0c7b0e6c71bfefcfc50ad43979290c2d198c74abd0d652492416e1427cbb",
  // 512-kernel/1.3.0 — first source-byte measurement release.
  // Retained so records bound under 1.3.0 remain verifiable.
  "862a91cebca4201cc67270c6144cba9c4a7cd797d2c5e02604daa2bae3f2d1fd",
  // 512-kernel/1.3.1 — (version, checksum) pair acceptance.
  // Retained so records bound under 1.3.1 remain verifiable.
  "6a644a7cd3e279efe4c77627b5c2bf381c5e3ce11f1341a6f67292265d104834",
  // 512-kernel/1.3.2 — build fingerprint of the vendored (live)
  // line's last fingerprint-stamping release.
  // Retained so records bound under 1.3.2 remain verifiable.
  "188fbf4f74536221ba2b6b4207e6b96e3190187be61f52d61031de39ca7c42a7",
  // 512-kernel/1.4.0 — build fingerprint of this line's last
  // fingerprint-stamping release.
  // Retained so records bound under 1.4.0 remain verifiable.
  "694543c560f5e6f9c8f7589159060c16ba40e64b4fa6b0d59f436373f29b76f7",
] as const;

export const SUPPORTED_KERNEL_CHECKSUMS = [
  KERNEL_IDENTITY_HASH,
  ...LEGACY_KERNEL_CHECKSUMS,
] as const;

/**
 * The named releases whose records this kernel accepts as valid.
 * A bind record is accepted only when its (kernel_version,
 * kernel_checksum) pair matches one entry exactly: the checksum
 * alone does not grandfather a record whose version string names a
 * different release, and a known version string does not rescue a
 * record carrying another release's checksum. Releases older than
 * 1.2.0 have checksums in LEGACY_KERNEL_CHECKSUMS for integrity
 * comparison, but no named pair here — their records were already
 * version-rejected under 1.2.0 and remain so.
 *
 * Each entry also carries the worksheet checksum that release's
 * records were bound against, measured from its filed release
 * archive: shape validation checks a record's worksheet against its
 * own release's entry, not against the validating kernel's own
 * worksheet. 1.2.0 has no measurable worksheet in the estate, so its
 * entry carries this kernel's own worksheet checksum — the standing
 * fallback from before per-release worksheet pairing.
 *
 * From 1.3.3 / 1.4.1 on, a release's kernel_checksum is the one
 * kernel hash of record (KERNEL_IDENTITY_HASH): the value earlier
 * releases carried in that field was the release's build fingerprint,
 * which is why the pre-1.3.3 entries below name fingerprints. Those
 * values are retained so the records bound under them remain
 * verifiable; the fingerprint itself is never a kernel hash again.
 */
export const SUPPORTED_KERNEL_RELEASES = [
  {
    kernel_version: "512-kernel/1.2.0",
    kernel_checksum:
      "b80d0c7b0e6c71bfefcfc50ad43979290c2d198c74abd0d652492416e1427cbb",
    worksheet_checksum: WORKSHEET_CHECKSUM,
  },
  {
    kernel_version: "512-kernel/1.3.0",
    kernel_checksum:
      "862a91cebca4201cc67270c6144cba9c4a7cd797d2c5e02604daa2bae3f2d1fd",
    worksheet_checksum:
      "6219b02cdf0f4c09b01f6d52d0c465c0f78c507a1ce0ae599979a54741f2a171",
  },
  {
    kernel_version: "512-kernel/1.3.1",
    kernel_checksum:
      "6a644a7cd3e279efe4c77627b5c2bf381c5e3ce11f1341a6f67292265d104834",
    worksheet_checksum:
      "6219b02cdf0f4c09b01f6d52d0c465c0f78c507a1ce0ae599979a54741f2a171",
  },
  {
    // The vendored (live) line's last fingerprint-stamping release.
    // Admitted so this kernel can validate the records the live
    // service bound under 1.3.2.
    kernel_version: "512-kernel/1.3.2",
    kernel_checksum:
      "188fbf4f74536221ba2b6b4207e6b96e3190187be61f52d61031de39ca7c42a7",
    worksheet_checksum:
      "64e9fd950c1645e968872c7f0b55a8421aa66c3daaea48793439616b8166ee02",
  },
  {
    // This line's last fingerprint-stamping release.
    kernel_version: "512-kernel/1.4.0",
    kernel_checksum:
      "694543c560f5e6f9c8f7589159060c16ba40e64b4fa6b0d59f436373f29b76f7",
    worksheet_checksum:
      "6219b02cdf0f4c09b01f6d52d0c465c0f78c507a1ce0ae599979a54741f2a171",
  },
  {
    // The live line's current release, stamping the identity hash.
    // Admitted so this kernel can validate the records the live
    // service binds now.
    kernel_version: "512-kernel/1.3.3",
    kernel_checksum: KERNEL_IDENTITY_HASH,
    worksheet_checksum:
      "64e9fd950c1645e968872c7f0b55a8421aa66c3daaea48793439616b8166ee02",
  },
  {
    kernel_version: KERNEL_VERSION,
    kernel_checksum: KERNEL_IDENTITY_HASH,
    worksheet_checksum: WORKSHEET_CHECKSUM,
  },
] as const;

export type KernelIntegrityFailure = "kernel_checksum";

/**
 * The kernel build fingerprint is the canonical hash of the
 * measurement core of the manifest: { files, kernel_version,
 * measurement }. It is a pure function of the manifest data — no
 * function source text, no environment input — so it computes
 * identically everywhere. scripts/source-integrity.mjs recomputes
 * the same value from the source files on disk; the two computations
 * agreeing is the release verification. (The checks / gateChecks
 * parameters are accepted for call compatibility with 1.2.0 and
 * ignored: the measurement no longer inspects running code.)
 */
export async function computeKernelBuildFingerprint(
  checks?: KernelCheckSet,
  gateChecks?: GateCheckSet,
): Promise<string> {
  void checks;
  void gateChecks;
  const manifest = buildKernelSourceManifest();
  return hashCanonical({
    files: manifest.files,
    kernel_version: manifest.kernel_version,
    measurement: manifest.measurement,
  });
}

/**
 * Self-verification has two halves under byte measurement:
 *
 * 1. The manifest carried in the library recomputes to the kernel
 *    build fingerprint recorded at release time.
 * 2. The check sets handed to the kernel are the kernel's own
 *    registered sets — compared by reference identity, never by
 *    source text. A substituted check function is a changed check
 *    and fails self-verification before any check runs, exactly as
 *    it did under 1.2.0's source measurement.
 */
function isRegisteredCheckSet(checks: KernelCheckSet): boolean {
  const names = Object.keys(CHECK_VERSIONS) as (keyof KernelCheckSet)[];
  return (
    Object.keys(checks).length === names.length &&
    names.every((name) => checks[name] === KERNEL_CHECKS[name])
  );
}

function isRegisteredGateCheckSet(gateChecks: GateCheckSet): boolean {
  const names = Object.keys(GATE_CHECKS) as (keyof GateCheckSet)[];
  return (
    Object.keys(gateChecks).length === names.length &&
    names.every((name) => gateChecks[name] === GATE_CHECKS[name])
  );
}

export async function verifyKernelIntegrity(
  checks?: KernelCheckSet,
  gateChecks?: GateCheckSet,
): Promise<
  | { ok: true; computed: string }
  | {
      ok: false;
      failed_self_check: KernelIntegrityFailure;
      computed: string;
    }
> {
  const computed = await computeKernelBuildFingerprint();
  if (
    computed !== KERNEL_BUILD_FINGERPRINT ||
    !isRegisteredCheckSet(checks ?? KERNEL_CHECKS) ||
    !isRegisteredGateCheckSet(gateChecks ?? GATE_CHECKS)
  ) {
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
    kernelChecksum: KERNEL_IDENTITY_HASH,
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
    kernel_checksum: KERNEL_IDENTITY_HASH,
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
          kernel_checksum: KERNEL_IDENTITY_HASH,
        }
      : null,
    failed_self_check: null,
    checks_evaluated: true,
    check_receipt: checkReceipt,
  };
}

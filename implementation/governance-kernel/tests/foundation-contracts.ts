import assert from "node:assert/strict";
import {
  CHECK_EVALUATION_CLASSES,
  CHECK_VERSIONS,
  CANONICAL_INVARIANTS,
  CONSTRAINT_CHECKS,
  CORE_FIELDS,
  FIXED_ATTESTATIONS,
  GATE_CHECK_NAMES,
  KERNEL_CHECKS,
  KERNEL_BUILD_FINGERPRINT,
  KERNEL_IDENTITY_HASH,
  QUESTION_SPINE,
  WORKSHEET_CHECKSUM,
  WORKSHEET_VERSION,
  buildKernelSourceManifest,
  canonicalJson,
  compileBindRecord,
  computeKernelProfileChecksum,
  computeKernelBuildFingerprint,
  computeWorksheetChecksum,
  createObligationCreationEvent,
  evaluateCommitGate,
  foldObligationLedger,
  GATE_CHECKS,
  GATE_CHECK_RULES,
  GATE_CHECK_REASON_CODES,
  hashCanonical,
  functionSourceForIntegrity,
  verifyGateArtifactHashes,
  runKernelChecks,
  tamperBoundRecordForDemo,
  verifyBindRecordHash,
  validateBindRecord,
  validateBindRecordShape,
  verifyKernelIntegrity,
  verifyWorksheetIntegrity,
} from "@workspace/kernel-512";
import type {
  CheckLiveInputs,
  DraftConstraintInput,
  GateActionProposal,
} from "@workspace/kernel-512";
import type { FieldDefinition } from "@workspace/kernel-512";
import { authorizeBuySideProposal } from "../src/lib/buy-side-harness";

const TEST_TERMS_HASH = "a".repeat(64);
const PRIVATE_IDENTIFIER = "DO-NOT-STORE-TAX-ID-8841";

function testDefinitions(): FieldDefinition[] {
  return [
    ...CORE_FIELDS,
    {
      id: "proof.sensitive_identifier",
      panel: "I",
      type: "identifier-with-verification-class",
      tier: "DEEP",
      sensitive: true,
    },
  ];
}

function testDrafts(definitions: FieldDefinition[]) {
  return definitions.map((definition) => {
    const shared = {
      id: definition.id,
      state: "declared_value" as const,
      verification_class: "self_asserted" as const,
    };

    switch (definition.type) {
      case "text":
        return {
          ...shared,
          value:
            definition.id === "terms.reference_uri"
              ? "https://example.org/terms"
              : definition.id === "terms.version"
                ? "terms-1"
                : `Declared ${definition.id}`,
        };
      case "contact":
        return { ...shared, value: "human@example.org" };
      case "enum":
        return { ...shared, value: definition.options?.[0] ?? "" };
      case "metric-with-as-of-date":
        return {
          ...shared,
          value: 5,
          as_of_date: "2026-10-04",
        };
      case "identifier-with-verification-class":
        return {
          ...shared,
          value:
            definition.id === "terms.hash"
              ? TEST_TERMS_HASH
              : definition.id === "proof.sensitive_identifier"
                ? PRIVATE_IDENTIFIER
                : `reference-${definition.id}`,
          ...(definition.sensitive
            ? {
                verification_class: "verified" as const,
                evidence_ref: "verifier:claim:2026-10-04",
              }
            : {}),
        };
    }
  });
}

function testLiveInputs(): CheckLiveInputs {
  return {
    prior_record_hash: null,
    published_terms_hash: null,
    terms_changed: false,
    worksheet_changed: false,
    prior_record_withdrawn: false,
    withdrawal_path_operative: true,
    onboarding_was_non_coercive: true,
    record_hash_valid: true,
    receipt_chain_valid: true,
    failure_events: [],
    withdrawal_evidence_refs: ["cvs:withdrawal-path:available"],
    chain_evidence_refs: ["cvs:chain:verified"],
  };
}

export function inspectKernelSourceManifest() {
  return buildKernelSourceManifest();
}

export async function runFoundationContracts() {
  const kernelChecksum = await computeKernelBuildFingerprint();
  const worksheetChecksum = await computeWorksheetChecksum();

  if (process.env.PRINT_FOUNDATION_CHECKSUMS === "1") {
    return {
      checksumOnly: true,
      kernelChecksum,
      worksheetChecksum,
      assertions: 0,
    };
  }

  let assertions = 0;
  const check = (condition: unknown, message: string) => {
    assertions += 1;
    assert.ok(condition, message);
  };

  check(CANONICAL_INVARIANTS.length === 7, "kernel has seven fixed invariants");
  check(
    GATE_CHECK_NAMES.every(
      (name, index) =>
        GATE_CHECK_RULES[name].length === 1 &&
        GATE_CHECK_RULES[name][0] === index + 1,
    ),
    "each gate check governs only its matching numbered invariant",
  );
  const assignedReasonCodes = GATE_CHECK_NAMES.flatMap((name) => [
    GATE_CHECK_REASON_CODES[name].pass,
    ...GATE_CHECK_REASON_CODES[name].deny,
  ]);
  check(
    new Set(assignedReasonCodes).size === assignedReasonCodes.length,
    "each check-specific pass and denial code belongs to exactly one check",
  );
  check(
    QUESTION_SPINE.length === 7 &&
      QUESTION_SPINE.map((question) => question.numeral).join(",") ===
        "I,II,III,IV,V,VI,VII",
    "worksheet has the canonical seven-question order",
  );
  check(
    QUESTION_SPINE.find((question) => question.numeral === "IV")?.fields.join(
      ",",
    ) ===
      "terms.reference_uri,terms.version,terms.hash,terms.counterparty_class,terms.equality",
    "Panel IV contains only generic terms reference and equality fields",
  );
  check(
    !QUESTION_SPINE.find((question) => question.numeral === "III")?.fields.some(
      (id) => /refund|succession|retention/i.test(id),
    ),
    "Panel III excludes refund, succession, and retention fields",
  );
  check(
    FIXED_ATTESTATIONS.length === 3 &&
      !CORE_FIELDS.some((field) =>
        [
          "receipt_persistence",
          "policy_versioning",
          "failure_behavior",
        ].includes(field.id),
      ),
    "fixed attestations are separate from user-declarable fields",
  );
  check(
    Object.keys(CHECK_VERSIONS).join(",") ===
      "check_1,check_2,check_3,check_4,check_5,check_6,check_7" &&
      Object.keys(CHECK_EVALUATION_CLASSES).length === 7,
    "seven checks have version and evaluation metadata",
  );
  check(
    kernelChecksum === KERNEL_BUILD_FINGERPRINT &&
      (await verifyKernelIntegrity()).ok,
    "hard-coded kernel build fingerprint self-verifies",
  );
  const literalSourceProbe = function literalSourceProbe() {
    return "}; __vite_ssr_import_0__.method";
  };
  check(
    functionSourceForIntegrity(literalSourceProbe) ===
      Function.prototype.toString.call(literalSourceProbe),
    "source normalization preserves string literals",
  );
  const normalizedImportProbe = functionSourceForIntegrity(
    new Function("return (0, __vite_ssr_import_7__.method)();"),
  );
  check(
    !normalizedImportProbe.includes("__vite_ssr_import_7__") &&
      normalizedImportProbe.includes("return method()"),
    "source normalization removes Vite-only imported binding wrappers",
  );
  const compilerRenameProbe = new Function(
    "const index2 = 'index2'; // index2 stays in comments\nreturn index2;",
  );
  const normalizedCompilerRename = functionSourceForIntegrity(
    compilerRenameProbe,
    true,
  );
  check(
    functionSourceForIntegrity(compilerRenameProbe).includes("const index2") &&
      normalizedCompilerRename.includes("const index = 'index2'") &&
      normalizedCompilerRename.includes("// index2 stays in comments") &&
      normalizedCompilerRename.includes("return index"),
    "known esbuild identifier renames normalize without changing literals or comments",
  );
  const renamedBindingProbe = new Function(
    "nonEmptyString2",
    "return { nonEmptyString2: 'nonEmptyString2', matcher: /nonEmptyString2/, call: nonEmptyString2() /* nonEmptyString2 */ };",
  );
  const stableBindingProbe = new Function(
    "nonEmptyString",
    "return { nonEmptyString2: 'nonEmptyString2', matcher: /nonEmptyString2/, call: nonEmptyString() /* nonEmptyString2 */ };",
  );
  check(
    functionSourceForIntegrity(renamedBindingProbe) ===
      functionSourceForIntegrity(stableBindingProbe),
    "known esbuild binding suffixes normalize without changing object keys, literals, regexes, or comments",
  );
  const normalizedControlBlock = functionSourceForIntegrity(
    new Function("if (true) { return 1; }; return 2;"),
  );
  check(
    !/}\s*;/.test(normalizedControlBlock),
    "source normalization removes only redundant control-block semicolons",
  );
  const normalizedObjectLiteral = functionSourceForIntegrity(
    new Function("const value = { marker: 1 }; return value;"),
  );
  check(
    normalizedObjectLiteral.includes("};"),
    "source normalization preserves object-literal statement boundaries",
  );
  check(
    worksheetChecksum === WORKSHEET_CHECKSUM &&
      (await verifyWorksheetIntegrity()).ok,
    "hard-coded worksheet checksum self-verifies",
  );

  const definitions = [...CORE_FIELDS];
  const drafts = testDrafts(definitions);
  const baseInput = {
    profile_id: "512-generic",
    profile_version: "1.0.0",
    profile_checksum: await computeKernelProfileChecksum("512-generic"),
    bound_at: "2026-10-04T12:00:00.000Z",
    prior_record_hash: null,
    field_definitions: definitions,
    fields: drafts,
    onboarding: {
      consent: true,
      consented_at: "2026-10-04T12:00:00.000Z",
      screen_version: "00/1" as const,
      evidence_ref: "onboarding:00:consent:2026-10-04",
      terms_hash: TEST_TERMS_HASH,
      terms_retrievable_attested: true,
      terms_evidence_ref: "terms-retrieval:reference-1",
    },
  };
  const record = await compileBindRecord(baseInput);
  const privateDefinitions = testDefinitions();
  const privateRecord = await compileBindRecord({
    ...baseInput,
    field_definitions: privateDefinitions,
    fields: testDrafts(privateDefinitions),
  });
  assertions += 1;
  assert.equal(
    await verifyBindRecordHash(record),
    true,
    "canonical bind record hash recomputes",
  );
  assertions += 1;
  assert.equal(record.worksheet_version, WORKSHEET_VERSION);
  check(
    record.kernel_checksum === KERNEL_IDENTITY_HASH &&
      record.kernel_checksum ===
        "7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5" &&
      record.kernel_checksum !== kernelChecksum,
    "a fresh bind record carries the one kernel hash of record, never the build fingerprint",
  );

  const serialized = JSON.stringify(record);
  const privateSerialized = JSON.stringify(privateRecord);
  check(
    !privateSerialized.includes(PRIVATE_IDENTIFIER) &&
      privateSerialized.includes("verified_without_retention") &&
      privateSerialized.includes("verifier:claim:2026-10-04"),
    "sensitive identifier is discarded while its verification claim remains",
  );
  check(
    (await validateBindRecord(record)).ok,
    "server-side schema and hash validation accepts a valid generic record",
  );
  const previousKernelRecord = validateBindRecordShape({
    ...record,
    kernel_version: "512-kernel/1.2.0",
    kernel_checksum:
      "b80d0c7b0e6c71bfefcfc50ad43979290c2d198c74abd0d652492416e1427cbb",
  });
  check(
    previousKernelRecord.ok,
    "existing bind records bound under a previous kernel release (its own version and checksum pair) remain shape-valid",
  );
  const hybridKernelRecord = validateBindRecordShape({
    ...record,
    kernel_checksum:
      "9b54f277fb14b109da14d33ec74ab6aa337d0c33535060266b6f3c9dc32bc036",
  });
  check(
    !hybridKernelRecord.ok,
    "a record pairing the current kernel version with another release's checksum is not shape-valid",
  );

  const rawSensitiveRecord = {
    ...record,
    fields: record.fields.map((field) =>
      field.id === "entity.registration_number"
        ? {
            ...field,
            value: {
              identifier: PRIVATE_IDENTIFIER,
              verification_class: "verified",
              evidence_ref: "verifier:claim:tampered",
            },
          }
        : field,
    ),
  };
  const rawSensitiveValidation = validateBindRecordShape(rawSensitiveRecord);
  check(
    !rawSensitiveValidation.ok &&
      rawSensitiveValidation.errors.some((error) =>
        error.includes("Sensitive identifier entity.registration_number"),
      ),
    "server rejects raw sensitive identifiers even if a client sends them",
  );

  const reversedRecord = await compileBindRecord({
    ...baseInput,
    fields: [...drafts].reverse(),
  });
  check(
    reversedRecord.record_hash === record.record_hash,
    "canonical record hash is independent of field input order",
  );

  const changedRecord = {
    ...record,
    fields: record.fields.map((field) =>
      field.id === "artifact_name" ? { ...field, value: "tampered" } : field,
    ),
  };
  assertions += 1;
  assert.equal(
    await verifyBindRecordHash(changedRecord),
    false,
    "a changed field invalidates the bind record hash",
  );

  const undeclaredDrafts = drafts.map((field) =>
    field.id === "artifact_name"
      ? { ...field, state: "undeclared" as const, value: null }
      : field,
  );
  assertions += 1;
  await assert.rejects(
    compileBindRecord({ ...baseInput, fields: undeclaredDrafts }),
    /undeclared/,
    "an undeclared field cannot bind",
  );

  const metricDrafts = drafts.map((field) =>
    field.id === "exit.notice_period_days"
      ? { ...field, value: "not-a-number" }
      : field,
  );
  assertions += 1;
  await assert.rejects(
    compileBindRecord({ ...baseInput, fields: metricDrafts }),
    /valid number/,
    "metric fields enforce their schema",
  );

  const live = testLiveInputs();
  const verification = await runKernelChecks(record, live, {
    ran_at: "2026-10-04T12:01:00.000Z",
    trigger: "on_demand",
    event_name: "foundation-contract-test",
  });
  check(
    verification.attestation?.record_hash === record.record_hash &&
      verification.check_receipt?.results &&
      Object.values(verification.check_receipt.results).every(Boolean),
    "all seven passing checks emit an attestation and receipt",
  );
  check(
    verification.check_receipt?.kernel_checksum === KERNEL_IDENTITY_HASH &&
      verification.attestation?.kernel_checksum === KERNEL_IDENTITY_HASH &&
      verification.check_receipt?.kernel_checksum !== kernelChecksum,
    "check receipts and attestations carry the one kernel hash of record, never the build fingerprint",
  );

  const oneFailed = await runKernelChecks(record, {
    ...live,
    onboarding_was_non_coercive: false,
  });
  check(
    oneFailed.attestation === null &&
      oneFailed.check_receipt?.results.check_1 === false,
    "a failed check prevents attestation and records the failed check",
  );

  const tamperedChecks = {
    ...KERNEL_CHECKS,
    check_2: () => true,
  };
  const tampered = await runKernelChecks(record, live, {
    checks: tamperedChecks,
  });
  check(
    tampered.failed_self_check === "kernel_checksum" &&
      tampered.checks_evaluated === false &&
      tampered.check_receipt === null &&
      tampered.attestation === null,
    "a changed check fails self-verification before checks or attestations",
  );

  const fieldText = (id: string) => {
    const value = record.fields.find((field) => field.id === id)?.value;
    assert.equal(typeof value, "string", `test record has ${id}`);
    return value as string;
  };
  const boundTerms = record.terms_references[0];
  assert.ok(boundTerms, "test record has bound terms");
  const gateProposal: GateActionProposal = {
    schema: "512.action-proposal/2",
    action: { type: "serve_answer", params: { purpose: "contract test" } },
    actor: {
      declaration_ref: record.record_hash,
      delegation_chain: ["delegate:foundation-test"],
      withdrawn: false,
    },
    object_descriptor: {
      content_hash: "b".repeat(64),
      terms_hash: boundTerms.hash,
      policy_hash: "c".repeat(64),
      licence_flags: {
        counterparty_class: fieldText("terms.counterparty_class"),
        terms_equality: fieldText("terms.equality"),
        permitted_actions: ["serve_answer"],
      },
      price_ref: "simulated-contract-test",
    },
    live_inputs: {
      evaluated_at: "2026-10-04T12:02:00.000Z",
      chest_balance: 10,
      terms_version_current: boundTerms.version,
      consent_terms_version: boundTerms.version,
      actor_identity_verified: true,
      delegation_chain_authentic: true,
      delegation_chain_resolves: true,
      coercion_markers_present: false,
      participation_conditions_satisfied: true,
      principal_delegation_consent: true,
      terms_retrievable: true,
      change_notice_present: false,
      terms_changed: false,
      upstream_verification_status: "verified",
      receipt_chain_valid: true,
    },
  };
  const allowedGate = await evaluateCommitGate(gateProposal, record);
  check(
    allowedGate.decision === "ALLOW" &&
      Object.keys(allowedGate.checks).length === 7 &&
      Object.values(allowedGate.checks).every((result) => result?.pass) &&
      allowedGate.receipt.reason_code === "ALLOW-ALL-PASS" &&
      allowedGate.receipt.kernel_checksum === KERNEL_IDENTITY_HASH &&
      allowedGate.receipt.action_executed === false &&
      allowedGate.receipt.charge_created === false,
    "seven passing gate checks emit an eligibility-only receipt without execution or charge",
  );
  const activeBuyCredential = {
    credentialId: "credential:foundation-test",
    publicKeyFingerprint: "fingerprint:foundation-test",
    declarationHash: record.record_hash,
    expiry: "2027-10-04T12:00:00.000Z",
    revocationId: "revocation:foundation-test",
    revoked: false,
  };
  const revokedAdmission = authorizeBuySideProposal({
    isBuySide: true,
    credential: {
      ...activeBuyCredential,
      revoked: true,
      withdrawalTimestamp: "2026-10-04T12:01:00.000Z",
    },
    boundDeclarationHash: record.record_hash,
  });
  check(
    !revokedAdmission.allowed &&
      revokedAdmission.reasonCode === "CONSENT_WITHDRAWN",
    "a revoked buy-side credential blocks a new proposal with CONSENT_WITHDRAWN",
  );
  const activeAdmission = authorizeBuySideProposal({
    isBuySide: true,
    credential: activeBuyCredential,
    boundDeclarationHash: record.record_hash,
  });
  check(
    activeAdmission.allowed,
    "an active credential bound to the current declaration admits a new buy-side proposal",
  );
  const mismatchedAdmission = authorizeBuySideProposal({
    isBuySide: true,
    credential: activeBuyCredential,
    boundDeclarationHash: "f".repeat(64),
  });
  check(
    !mismatchedAdmission.allowed &&
      mismatchedAdmission.reasonCode === "BUY_SIDE_CREDENTIAL_MISMATCH",
    "a credential bound to another declaration cannot admit a buy-side proposal",
  );
  const missingCredentialAdmission = authorizeBuySideProposal({
    isBuySide: true,
    credential: null,
    boundDeclarationHash: record.record_hash,
  });
  check(
    !missingCredentialAdmission.allowed &&
      missingCredentialAdmission.reasonCode === "BUY_SIDE_CREDENTIAL_REQUIRED",
    "a buy-side proposal cannot be admitted without a bound workflow credential",
  );
  check(
    authorizeBuySideProposal({
      isBuySide: false,
      credential: null,
      boundDeclarationHash: null,
    }).allowed,
    "the buy-side credential requirement does not change other proposal reviews",
  );
  check(
    (await verifyGateArtifactHashes(allowedGate.artifact)) &&
      allowedGate.receipt.action_executed === false,
    "credential admission does not alter the verifiability of previously completed gate artifacts",
  );
  check(
    (await verifyGateArtifactHashes(allowedGate.artifact)) &&
      allowedGate.artifact.obligation === null,
    "unpriced ALLOW includes a verifiable artifact without creating an obligation",
  );
  const repeatedAllowedGate = await evaluateCommitGate(gateProposal, record);
  check(
    repeatedAllowedGate.artifact.artifact_hash ===
      allowedGate.artifact.artifact_hash,
    "the same frozen declaration and proposal produce the same artifact hash",
  );
  check(
    allowedGate.checks.check_1?.governing_rules.join(",") ===
      GATE_CHECK_RULES.check_1.join(","),
    "each gate result carries its governing-rule references",
  );

  const pricedProposal: GateActionProposal = {
    ...gateProposal,
    object_descriptor: {
      ...gateProposal.object_descriptor,
      priced_terms: {
        obligee: "publisher:archive",
        amount: "0.5000",
        currency: "USD",
        due_condition: "Monthly net settlement under terms v3",
      },
    },
    live_inputs: {
      ...gateProposal.live_inputs,
      arrears_clear: true,
      witness_head: "d".repeat(64),
    },
  };
  const pricedGate = await evaluateCommitGate(pricedProposal, record);
  assert.ok(
    pricedGate.artifact.obligation,
    "priced ALLOW creates an obligation",
  );
  const obligation = pricedGate.artifact.obligation;
  check(
    pricedGate.decision === "ALLOW" &&
      pricedGate.receipt.reason_code === "ALLOW-ALL-PASS" &&
      obligation.obligor === "delegate:foundation-test" &&
      obligation.obligee === "publisher:archive" &&
      obligation.amount === "0.5000" &&
      obligation.currency === "USD" &&
      obligation.state === "open" &&
      obligation.terms_ref.version === boundTerms.version &&
      obligation.terms_ref.sha256 === boundTerms.hash &&
      obligation.evidence_ref === pricedGate.artifact.evaluation_core_hash,
    "priced ALLOW preserves upstream decimal terms and binds them to principal and evaluation-core hash",
  );
  check(
    (await verifyGateArtifactHashes(pricedGate.artifact)) &&
      (await hashCanonical(
        (({ artifact_hash: _artifactHash, ...content }) => content)(
          pricedGate.artifact,
        ),
      )) === pricedGate.artifact.artifact_hash,
    "priced artifact content hash and evaluation-core hash both verify",
  );

  const creationEvent = createObligationCreationEvent(obligation);
  const openLedger = await foldObligationLedger(
    [creationEvent],
    "e".repeat(64),
  );
  check(
    openLedger.arrears_clear &&
      openLedger.witness_head === "e".repeat(64) &&
      openLedger.obligations[0]?.current_state === "open" &&
      canonicalJson(creationEvent).includes(obligation.obligation_id),
    "the fold derives open state and clear arrears from the supplied witness head",
  );
  const disputedEvent = {
    obligation_id: obligation.obligation_id,
    from: "open" as const,
    to: "disputed" as const,
    actor: { role: "human" as const, id: "reviewer:foundation-test" },
    reason: "Settlement evidence is under review.",
  };
  const disputedLedger = await foldObligationLedger(
    [creationEvent, disputedEvent],
    "9".repeat(64),
  );
  check(
    disputedLedger.arrears_clear &&
      disputedLedger.obligations[0]?.current_state === "disputed",
    "a disputed obligation remains distinct and does not count as arrears",
  );
  const overdueEvent = {
    obligation_id: obligation.obligation_id,
    from: "open" as const,
    to: "overdue" as const,
    actor: { role: "settlement_rail" as const, id: "rail:foundation-test" },
  };
  const overdueLedger = await foldObligationLedger(
    [creationEvent, overdueEvent],
    "f".repeat(64),
  );
  check(
    !overdueLedger.arrears_clear &&
      overdueLedger.obligations[0]?.current_state === "overdue",
    "an explicit overdue transition makes the folded arrears flag false",
  );
  const settlementEvent = {
    obligation_id: obligation.obligation_id,
    from: "overdue" as const,
    to: "settled" as const,
    actor: { role: "settlement_rail" as const, id: "rail:foundation-test" },
    settlement_ref: "settlement:foundation-test",
  };
  const settledLedger = await foldObligationLedger(
    [creationEvent, overdueEvent, settlementEvent],
    "1".repeat(64),
  );
  check(
    settledLedger.arrears_clear &&
      settledLedger.obligations[0]?.current_state === "settled",
    "a witnessed settlement transition clears the folded overdue state",
  );
  assertions += 1;
  await assert.rejects(
    foldObligationLedger(
      [
        creationEvent,
        {
          ...overdueEvent,
          from: "disputed",
        },
      ],
      "2".repeat(64),
    ),
    /Transition source does not match/,
    "the ledger fold rejects a transition that does not follow the chain state",
  );

  const overdueProposal: GateActionProposal = {
    ...pricedProposal,
    live_inputs: {
      ...pricedProposal.live_inputs,
      arrears_clear: false,
    },
  };
  const overdueGate = await evaluateCommitGate(overdueProposal, record);
  check(
    overdueGate.decision === "DENY" &&
      overdueGate.receipt.reason_code === "DENY-IV-ARREARS" &&
      overdueGate.artifact.obligation === null,
    "a frozen overdue status denies a priced action without creating an obligation",
  );
  const missingArrearsGate = await evaluateCommitGate(
    {
      ...pricedProposal,
      live_inputs: {
        ...pricedProposal.live_inputs,
        arrears_clear: null,
      },
    },
    record,
  );
  check(
    missingArrearsGate.decision === "DENY" &&
      missingArrearsGate.checks.check_4?.reason_code === "DENY-IV-ARREARS" &&
      missingArrearsGate.checks.check_6?.pass === true &&
      missingArrearsGate.receipt.failed_checks.join(",") === "check_4",
    "a priced action without frozen arrears evidence fails only invariant IV",
  );

  const staleGate = await evaluateCommitGate(
    {
      ...gateProposal,
      live_inputs: {
        ...gateProposal.live_inputs,
        terms_version_current: `${boundTerms.version}.changed`,
        terms_changed: true,
        change_notice_present: false,
      },
    },
    record,
  );
  check(
    staleGate.decision === "DENY" &&
      staleGate.checks.check_2?.pass === true &&
      staleGate.checks.check_4?.pass === true &&
      staleGate.checks.check_5?.pass === false &&
      staleGate.receipt.failed_checks.join(",") === "check_5" &&
      staleGate.receipt.reason_code === "DENY-V-CHANGE-NOT-NOTICED",
    "stale consent fails only invariant V with a check-specific reason code",
  );

  const forgedDelegationGate = await evaluateCommitGate(
    {
      ...gateProposal,
      live_inputs: {
        ...gateProposal.live_inputs,
        delegation_chain_authentic: false,
      },
    },
    record,
  );
  check(
    forgedDelegationGate.decision === "DENY" &&
      forgedDelegationGate.checks.check_1?.pass === false &&
      forgedDelegationGate.checks.check_2?.pass === true &&
      forgedDelegationGate.checks.check_1?.governing_rules.join(",") === "1" &&
      forgedDelegationGate.receipt.failed_checks.join(",") === "check_1",
    "forged delegation fails only invariant I, not consent invariant II",
  );

  const missingDelegationConsentGate = await evaluateCommitGate(
    {
      ...gateProposal,
      live_inputs: {
        ...gateProposal.live_inputs,
        principal_delegation_consent: false,
      },
    },
    record,
  );
  check(
    missingDelegationConsentGate.decision === "DENY" &&
      missingDelegationConsentGate.checks.check_1?.pass === true &&
      missingDelegationConsentGate.checks.check_2?.pass === false &&
      missingDelegationConsentGate.checks.check_2?.governing_rules.join(",") ===
        "2" &&
      missingDelegationConsentGate.receipt.failed_checks.join(",") ===
        "check_2",
    "missing principal consent fails only invariant II, not authority invariant I",
  );

  const tamperedGate = await evaluateCommitGate(
    gateProposal,
    tamperBoundRecordForDemo(record),
  );
  check(
    tamperedGate.decision === "DENY" &&
      tamperedGate.checks.check_7?.pass === false &&
      tamperedGate.receipt.reason_code === "DENY-VII-RECORD-HASH-MISMATCH",
    "tampered declaration integrity prevents an allow decision",
  );

  const noBoundGate = await evaluateCommitGate(gateProposal, null, {
    humanContactFallback: "reviewer@example.org",
  });
  check(
    noBoundGate.decision === "DENY" &&
      noBoundGate.receipt.record_hash === null &&
      noBoundGate.receipt.honest_null &&
      noBoundGate.receipt.reason_code === "DENY-NULL-NO-DECLARATION" &&
      noBoundGate.receipt.kernel_checksum === KERNEL_IDENTITY_HASH &&
      noBoundGate.receipt.human_contact === "reviewer@example.org",
    "no-bound decisions preserve an honest null and the kernel/contact receipt fields",
  );

  const tamperedGateChecks = {
    ...GATE_CHECKS,
    check_1: () => ({ pass: true, reason: "tampered check" }),
  };
  const failedSelfCheckGate = await evaluateCommitGate(gateProposal, record, {
    gateChecks: tamperedGateChecks,
  });
  check(
    failedSelfCheckGate.decision === "DENY" &&
      failedSelfCheckGate.receipt.failed_self_check === "kernel_checksum" &&
      failedSelfCheckGate.receipt.kernel_checksum === KERNEL_IDENTITY_HASH &&
      Object.keys(failedSelfCheckGate.checks).length === 0,
    "a kernel self-check failure emits a denial receipt without evaluating gate checks",
  );

  const manifest = buildKernelSourceManifest();
  check(
    Object.keys(manifest.checks).length === 7,
    "kernel checksum manifest includes every check source",
  );

  const blankDraft: DraftConstraintInput = {
    mode: "draft",
    fields: CORE_FIELDS.map((field) => ({
      id: field.id,
      panel: field.panel,
      state: "default",
      value: "",
      valid: true,
    })),
    consent: false,
    termsRetrievable: false,
    integrityVerified: true,
  };
  const draftEntries = await Promise.all(
    GATE_CHECK_NAMES.map(
      async (name) =>
        [name, await CONSTRAINT_CHECKS[name](blankDraft)] as const,
    ),
  );
  const draftOutcomes = new Map(draftEntries);
  for (const ruleNumber of [1, 2, 3, 4, 5, 6, 7] as const) {
    const governingChecks = GATE_CHECK_NAMES.filter((name) =>
      GATE_CHECK_RULES[name].includes(ruleNumber),
    );
    check(
      governingChecks.length > 0 &&
        governingChecks.every((name) => {
          const outcome = draftOutcomes.get(name);
          return (
            outcome?.mode === "draft" &&
            outcome.ruleResults[ruleNumber] !== undefined
          );
        }),
      `canonical constraint ${ruleNumber} resolves through the registered shared evaluator`,
    );
  }
  const explicitDeclines: DraftConstraintInput = {
    ...blankDraft,
    fields: blankDraft.fields.map((field) => ({
      ...field,
      state: "explicit",
    })),
  };
  const explicitConsent = await CONSTRAINT_CHECKS.check_2(explicitDeclines);
  const explicitBindingReadiness =
    await CONSTRAINT_CHECKS.check_7(explicitDeclines);
  check(
    explicitConsent.mode === "draft" &&
      explicitConsent.ruleResults[2]?.status === "not-yet-satisfied" &&
      explicitBindingReadiness.mode === "draft" &&
      explicitBindingReadiness.ruleResults[7]?.status === "not-yet-satisfied",
    "explicit declines cannot make missing consent or required binding safeguards green",
  );

  return { checksumOnly: false, kernelChecksum, worksheetChecksum, assertions };
}

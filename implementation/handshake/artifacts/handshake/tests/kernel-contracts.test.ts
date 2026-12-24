import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createServer } from "vite";
import {
  KERNEL_BUILD_FINGERPRINT,
  KERNEL_IDENTITY_HASH,
  KERNEL_VERSION,
  verifyKernelIntegrity,
} from "@workspace/kernel-512";
import { EXPECTED_CHECKSUM } from "../src/binding";

const ONE_HASH = "7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5";

// Amendments applied to the temporary copy of the archived foundation
// suite (extracted from 0_512-kernel-source_1793654251040.zip), on top
// of the legacy-scenario amendment below. The 1.3.3 kernel renamed its
// build-fingerprint exports; the archived suite's fingerprint sites
// follow the rename, and its gate-receipt sites now name the one
// kernel hash of record. Each amendment must match exactly once.
const FOUNDATION_RENAME_AMENDMENTS: Array<[string, string]> = [
  ["  KERNEL_CHECKSUM,\n", "  KERNEL_BUILD_FINGERPRINT,\n  KERNEL_IDENTITY_HASH,\n"],
  ["  computeKernelChecksum,\n", "  computeKernelBuildFingerprint,\n"],
  [
    "const kernelChecksum = await computeKernelChecksum();",
    "const kernelChecksum = await computeKernelBuildFingerprint();",
  ],
  [
    "kernelChecksum === KERNEL_CHECKSUM && (await verifyKernelIntegrity()).ok,",
    "kernelChecksum === KERNEL_BUILD_FINGERPRINT && (await verifyKernelIntegrity()).ok,",
  ],
  [
    "allowedGate.receipt.kernel_checksum === KERNEL_CHECKSUM &&",
    "allowedGate.receipt.kernel_checksum === KERNEL_IDENTITY_HASH &&",
  ],
  [
    "noBoundGate.receipt.kernel_checksum === KERNEL_CHECKSUM &&",
    "noBoundGate.receipt.kernel_checksum === KERNEL_IDENTITY_HASH &&",
  ],
  [
    "failedSelfCheckGate.receipt.kernel_checksum === KERNEL_CHECKSUM &&",
    "failedSelfCheckGate.receipt.kernel_checksum === KERNEL_IDENTITY_HASH &&",
  ],
];

// D-1 proof module, written to a temp directory and loaded with both
// kernel lines aliased in. It compiles a fresh record with the live
// (vendored, 1.3.3) kernel and validates it with the archive (1.4.1)
// kernel, then does the same for the genuine filed 1.3.2 record.
const D1_PROOF_MODULE = `
import assert from "node:assert/strict";
import * as live from "@workspace/kernel-512";
import * as archive from "@archive/kernel-512";

const TEST_TERMS_HASH = "a".repeat(64);
const ONE_HASH = "7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5";

function testDrafts(definitions) {
  return definitions.map((definition) => {
    const shared = {
      id: definition.id,
      state: "declared_value",
      verification_class: "self_asserted",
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
                : "Declared " + definition.id,
        };
      case "contact":
        return { ...shared, value: "human@example.org" };
      case "enum":
        return { ...shared, value: definition.options ? definition.options[0] : "" };
      case "metric-with-as-of-date":
        return { ...shared, value: 5, as_of_date: "2026-10-04" };
      case "identifier-with-verification-class":
        return {
          ...shared,
          value:
            definition.id === "terms.hash"
              ? TEST_TERMS_HASH
              : "reference-" + definition.id,
          ...(definition.sensitive
            ? {
                verification_class: "verified",
                evidence_ref: "verifier:claim:2026-10-04",
              }
            : {}),
        };
      default:
        return { ...shared, value: "Declared " + definition.id };
    }
  });
}

export async function runD1Proof(filedRecord) {
  assert.equal(live.KERNEL_VERSION, "512-kernel/1.3.3");
  assert.equal(archive.KERNEL_VERSION, "512-kernel/1.4.1");
  assert.equal(live.KERNEL_IDENTITY_HASH, ONE_HASH);
  assert.equal(archive.KERNEL_IDENTITY_HASH, ONE_HASH);

  const definitions = [...live.CORE_FIELDS];
  const fresh = await live.compileBindRecord({
    profile_id: "512-generic",
    profile_version: "1.0.0",
    profile_checksum: await live.computeKernelProfileChecksum("512-generic"),
    bound_at: "2026-10-04T12:00:00.000Z",
    prior_record_hash: null,
    field_definitions: definitions,
    fields: testDrafts(definitions),
    onboarding: {
      consent: true,
      consented_at: "2026-10-04T12:00:00.000Z",
      screen_version: "00/1",
      evidence_ref: "onboarding:00:consent:2026-10-04",
      terms_hash: TEST_TERMS_HASH,
      terms_retrievable_attested: true,
      terms_evidence_ref: "terms-retrieval:reference-1",
    },
  });

  // Anti-recurrence: the fresh live record carries the one hash.
  assert.equal(fresh.kernel_checksum, ONE_HASH);
  assert.notEqual(fresh.kernel_checksum, live.KERNEL_BUILD_FINGERPRINT);

  // D-1, fresh record: the archive kernel shape-validates and
  // hash-verifies the live line's fresh 1.3.3 record.
  const freshShape = archive.validateBindRecordShape(
    JSON.parse(JSON.stringify(fresh)),
  );
  assert.equal(
    freshShape.ok,
    true,
    freshShape.ok ? "" : freshShape.errors.join("; "),
  );
  assert.equal(await archive.verifyBindRecordHash(fresh), true);

  // D-1, filed record: the genuine record bound under 512-kernel/1.3.2
  // on 2026-11-15 (api-server fixture agreement-826204a4). The archive
  // kernel admits its (version, checksum) pair and its worksheet, and
  // its record hash verifies. Its shape validation stops only at the
  // declared difference: the record's entity.legal_type is
  // "Individual", a value the archive line's enum does not carry —
  // the same CORE_FIELDS difference that makes the two lines' profile
  // checksums differ. That remainder is declared, not closed here.
  assert.equal(filedRecord.kernel_version, "512-kernel/1.3.2");
  assert.equal(
    filedRecord.kernel_checksum,
    "188fbf4f74536221ba2b6b4207e6b96e3190187be61f52d61031de39ca7c42a7",
  );
  assert.equal(await archive.verifyBindRecordHash(filedRecord), true);
  const filedShape = archive.validateBindRecordShape(filedRecord);
  assert.equal(filedShape.ok, false);
  assert.ok(
    filedShape.errors.length > 0 &&
      filedShape.errors.every((error) => error.includes("entity.legal_type")),
    "archive shape errors on the filed record must be only the declared entity.legal_type difference, got: " +
      filedShape.errors.join("; "),
  );
  // The live kernel still shape-validates and hash-verifies its own
  // filed record, exactly as filed.
  const filedShapeLive = live.validateBindRecordShape(filedRecord);
  assert.equal(
    filedShapeLive.ok,
    true,
    filedShapeLive.ok ? "" : filedShapeLive.errors.join("; "),
  );
  assert.equal(await live.verifyBindRecordHash(filedRecord), true);

  return {
    freshRecordHash: fresh.record_hash,
    filedRecordHash: filedRecord.record_hash,
    filedShapeErrorsUnderArchive: filedShape.errors,
  };
}
`;

export default async function runKernelContracts() {
  const workspace = path.resolve(process.cwd(), "../..");
  const archive = path.join(workspace, "attached_assets/kernel-512-source-1.3.3_1798132230912.zip");
  const archiveHash = createHash("sha256").update(await readFile(archive)).digest("hex");
  assert.equal(archiveHash, "7a2b3fc3ca5cfa606ada5df0e81d69061fe8e2f7008e1879981aca2b00393591");
  const files = ["package.json", "tsconfig.json", "README.library.md",
    "scripts/source-integrity.mjs", "integrity/SHA256SUMS", ...[
    "index", "schema", "types", "canonical", "checks", "commit-gate", "bind",
    "record-hash", "worksheet", "obligation-ledger", "profiles", "source-manifest",
  ].map(name => `src/${name}.ts`)];
  for (const file of files) {
    const imported = await readFile(path.join(workspace, "lib/kernel-512", file));
    const archived = execFileSync("unzip", ["-p", archive, `lib/kernel-512/${file}`]);
    assert.deepEqual(imported, archived, `Byte mismatch: ${file}`);
  }
  const integrity = await verifyKernelIntegrity();
  assert.equal(KERNEL_VERSION, "512-kernel/1.3.3");
  assert.equal(EXPECTED_CHECKSUM, ONE_HASH);
  assert.equal(KERNEL_IDENTITY_HASH, ONE_HASH);
  assert.equal(integrity.ok, true);
  assert.equal(integrity.computed, KERNEL_BUILD_FINGERPRINT);
  assert.notEqual(integrity.computed, ONE_HASH);
  const sourceIntegrity = execFileSync("node", ["scripts/source-integrity.mjs", "verify"], {
    cwd: path.join(workspace, "lib/kernel-512"), encoding: "utf8",
  }).trim();
  assert.match(sourceIntegrity, /OK — 11 files, 119761 bytes, all hashes match/);
  // The release ZIP contains the library only. Extract the original foundation
  // suite and helpers, then amend only its legacy scenarios and its renamed
  // fingerprint exports in the temporary test copy. The archived sources and
  // imported release are never modified.
  const foundationArchive = path.join(workspace, "attached_assets/0_512-kernel-source_1793654251040.zip");
  const temp = await mkdtemp(path.join(os.tmpdir(), "512-foundation-"));
  execFileSync("unzip", ["-q", foundationArchive, "-d", temp]);
  const foundationFile = path.join(temp, "artifacts/governance-kernel/tests/foundation-contracts.ts");
  let foundationSource = await readFile(foundationFile, "utf8");
  const originalLegacyScenario = `  const previousKernelRecord = validateBindRecordShape({
    ...record,
    kernel_checksum:
      "9b54f277fb14b109da14d33ec74ab6aa337d0c33535060266b6f3c9dc32bc036",
  });
  check(
    previousKernelRecord.ok,
    "existing bind records using the previously pinned kernel checksum remain shape-valid",
  );`;
  const releaseLegacyScenarios = `  const previousKernelRecord = validateBindRecordShape({
    ...record,
    kernel_version: "512-kernel/1.2.0",
    kernel_checksum:
      "b80d0c7b0e6c71bfefcfc50ad43979290c2d198c74abd0d652492416e1427cbb",
  });
  check(
    previousKernelRecord.ok,
    "existing bind records using the genuine 1.2.0 release pair remain shape-valid",
  );
  const mismatchedKernelRecord = validateBindRecordShape({
    ...record,
    kernel_checksum:
      "9b54f277fb14b109da14d33ec74ab6aa337d0c33535060266b6f3c9dc32bc036",
  });
  check(
    !mismatchedKernelRecord.ok,
    "a current-version record using another release's checksum is not shape-valid",
  );`;
  assert.equal(foundationSource.split(originalLegacyScenario).length, 2,
    "The original foundation legacy scenario must appear exactly once.");
  foundationSource = foundationSource.replace(originalLegacyScenario, releaseLegacyScenarios);
  for (const [from, to] of FOUNDATION_RENAME_AMENDMENTS) {
    assert.equal(foundationSource.split(from).length, 2,
      `The foundation rename amendment must match exactly once: ${JSON.stringify(from)}`);
    foundationSource = foundationSource.replace(from, to);
  }
  await writeFile(foundationFile, foundationSource);
  const server = await createServer({
    configFile: false, root: temp,
    resolve: { alias: { "@workspace/kernel-512": path.join(workspace, "lib/kernel-512/src/index.ts") } },
    server: { middlewareMode: true, hmr: false, fs: { allow: [workspace, temp] } },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  let result;
  try {
    const suite = await server.ssrLoadModule("/artifacts/governance-kernel/tests/foundation-contracts.ts");
    result = await suite.runFoundationContracts();
    assert.equal(result.checksumOnly, false);
    assert.equal(result.kernelChecksum, KERNEL_BUILD_FINGERPRINT);
    assert.equal(result.assertions, 64);
  } finally {
    await server.close();
  }

  // D-1 proof: the archive kernel (512-kernel/1.4.1, implementation/
  // kernel-512) validates the live line's records. Run with both lines
  // aliased into one module; the filed record is the genuine fixture.
  const implementation = path.resolve(workspace, "..");
  const fixture = JSON.parse(await readFile(path.join(
    workspace, "artifacts/api-server/tests/fixtures/agreement-826204a4.json",
  ), "utf8"));
  const proofTemp = await mkdtemp(path.join(os.tmpdir(), "512-d1-proof-"));
  await writeFile(path.join(proofTemp, "d1-proof.ts"), D1_PROOF_MODULE);
  const proofServer = await createServer({
    configFile: false, root: proofTemp,
    resolve: { alias: {
      "@workspace/kernel-512": path.join(workspace, "lib/kernel-512/src/index.ts"),
      "@archive/kernel-512": path.join(implementation, "kernel-512/src/index.ts"),
    } },
    server: { middlewareMode: true, hmr: false, fs: { allow: [workspace, implementation, proofTemp] } },
    optimizeDeps: { noDiscovery: true, include: [] },
    // The archive kernel's tsconfig extends a base file outside this
    // repo's layout; the transform does not need it.
    esbuild: { tsconfigRaw: JSON.stringify({ compilerOptions: { target: "es2022" } }) },
  });
  let d1;
  try {
    const proof = await proofServer.ssrLoadModule("/d1-proof.ts");
    d1 = await proof.runD1Proof(fixture.record);
  } finally {
    await proofServer.close();
    await rm(proofTemp, { recursive: true, force: true });
    await rm(temp, { recursive: true, force: true });
  }

  return { status: "PASS", importedFilesByteIdentical: files.length, foundationAssertions: result.assertions,
    kernelVersion: KERNEL_VERSION, kernelChecksum: integrity.computed, archiveSha256: archiveHash, sourceIntegrity,
    d1Proof: d1,
    source: "Original foundation archive with the authorized legacy scenarios and the 1.3.3 fingerprint-export renames amended in its temporary test copy, run against byte-identical imported 1.3.3 library; D-1 proof run against the archive 1.4.1 kernel and the genuine filed 1.3.2 fixture record" };
}

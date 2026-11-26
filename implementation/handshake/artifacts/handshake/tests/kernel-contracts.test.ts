import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createServer } from "vite";
import { KERNEL_VERSION, verifyKernelIntegrity } from "@workspace/kernel-512";
import { EXPECTED_CHECKSUM } from "../src/binding";

export default async function runKernelContracts() {
  const workspace = path.resolve(process.cwd(), "../..");
  const archive = path.join(workspace, "attached_assets/kernel-512-source-1.3.2_1794679331731.zip");
  const archiveHash = createHash("sha256").update(await readFile(archive)).digest("hex");
  assert.equal(archiveHash, "f3013d1eef529eafd9687e9951383b08d9568c430fe0ef08fd7a74196ae7cad5");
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
  assert.equal(KERNEL_VERSION, "512-kernel/1.3.2");
  assert.equal(EXPECTED_CHECKSUM, "188fbf4f74536221ba2b6b4207e6b96e3190187be61f52d61031de39ca7c42a7");
  assert.equal(integrity.ok, true);
  assert.equal(integrity.computed, EXPECTED_CHECKSUM);
  const sourceIntegrity = execFileSync("node", ["scripts/source-integrity.mjs", "verify"], {
    cwd: path.join(workspace, "lib/kernel-512"), encoding: "utf8",
  }).trim();
  assert.match(sourceIntegrity, /OK — 11 files, 116898 bytes, all hashes match/);
  // The release ZIP contains the library only. Extract the original foundation
  // suite and helpers, then amend only its legacy scenarios in the temporary
  // test copy. The archived sources and imported release are never modified.
  const foundationArchive = path.join(workspace, "attached_assets/0_512-kernel-source_1793654251040.zip");
  const temp = await mkdtemp(path.join(os.tmpdir(), "512-foundation-"));
  execFileSync("unzip", ["-q", foundationArchive, "-d", temp]);
  const foundationFile = path.join(temp, "artifacts/governance-kernel/tests/foundation-contracts.ts");
  const foundationSource = await readFile(foundationFile, "utf8");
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
  await writeFile(foundationFile, foundationSource.replace(originalLegacyScenario, releaseLegacyScenarios));
  const server = await createServer({
    configFile: false, root: temp,
    resolve: { alias: { "@workspace/kernel-512": path.join(workspace, "lib/kernel-512/src/index.ts") } },
    server: { middlewareMode: true, hmr: false, fs: { allow: [workspace, temp] } },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const suite = await server.ssrLoadModule("/artifacts/governance-kernel/tests/foundation-contracts.ts");
    const result = await suite.runFoundationContracts();
    assert.equal(result.checksumOnly, false);
    assert.equal(result.kernelChecksum, EXPECTED_CHECKSUM);
    assert.equal(result.assertions, 64);
    return { status: "PASS", importedFilesByteIdentical: files.length, foundationAssertions: result.assertions,
      kernelVersion: KERNEL_VERSION, kernelChecksum: integrity.computed, archiveSha256: archiveHash, sourceIntegrity,
      source: "Original foundation archive with the two authorized legacy scenarios amended in its temporary test copy, run against byte-identical imported 1.3.2 library" };
  } finally {
    await server.close();
    await rm(temp, { recursive: true, force: true });
  }
}

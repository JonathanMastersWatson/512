# One-Hash Fix — Evidence Annex (2026-12-24)

Evidence, not canon. This file records the measured outputs of the
one-hash change: the 512 handshake now points only to the one correct
kernel hash — `7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5`,
the SHA-256 of the padded canonical kernel text, of record in
`00_PROOFS/512_KERNEL_PADDED_SHA256.md`, carried in lowercase (the
proof record's form; operator's case ruling, 24 December 2026). The
code's source-byte self-fingerprint is renamed `KERNEL_BUILD_FINGERPRINT`
and kept inside the code only. Successor releases: vendored/live
`512-kernel/1.3.3`, archive `512-kernel/1.4.1`. Every output below is
verbatim and labelled with the step that produced it.

## Step 1 — BEFORE: source-integrity verify, pristine tree (before any edit)

Vendored kernel (`implementation/handshake/lib/kernel-512`), command
`node scripts/source-integrity.mjs verify`:

```
512-kernel/1.3.2 188fbf4f74536221ba2b6b4207e6b96e3190187be61f52d61031de39ca7c42a7
OK — 11 files, 116898 bytes, all hashes match
```

Archive kernel (`implementation/kernel-512`), same command:

```
512-kernel/1.4.0 694543c560f5e6f9c8f7589159060c16ba40e64b4fa6b0d59f436373f29b76f7
OK — 11 files, 117909 bytes, all hashes match
```

## Step 2 — BEFORE: scripted bind receipt and identity readout, pristine tree

Captured with a temporary script (deleted after capture) that compiles
a BindRecord with the kernel's own foundation-suite inputs
(profile `512-generic`, bound_at `2026-10-04T12:00:00.000Z`, terms hash
`aaaa…` ×64) and prints `serviceIdentity()`, the record header, and
`receiptOf(record)`:

```
=== serviceIdentity() ===
{
  "service_display_name": "512 Handshake",
  "base_url": null,
  "base_url_state": "not_configured",
  "return_key_id": "512-handshake-return-1",
  "key_state": "not_provisioned",
  "public_key": null,
  "public_key_format": "ed25519-raw-32-base64url",
  "fingerprint": null,
  "fingerprint_words": null,
  "fingerprint_format": "sha256-raw-key-hex-first-16",
  "kernel_version": "512-kernel/1.3.2",
  "kernel_pin": "188fbf4f74536221ba2b6b4207e6b96e3190187be61f52d61031de39ca7c42a7"
}
=== compiled BindRecord (header fields) ===
{
  "schema": "512.bind-record/1",
  "kernel_version": "512-kernel/1.3.2",
  "kernel_checksum": "188fbf4f74536221ba2b6b4207e6b96e3190187be61f52d61031de39ca7c42a7",
  "worksheet_version": "512-worksheet/2.0.0",
  "worksheet_checksum": "64e9fd950c1645e968872c7f0b55a8421aa66c3daaea48793439616b8166ee02",
  "record_hash": "54e2bce5694ea6f7008b39227d5a0cbbcc71b9b9c0e8c94a9d59baa4556221ea"
}
=== receiptOf(record) — the 512-Receipt ===
{
  "declaration_hash": "54e2bce5694ea6f7008b39227d5a0cbbcc71b9b9c0e8c94a9d59baa4556221ea",
  "terms_hash": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "bound_at": "2026-10-04T12:00:00.000Z",
  "worksheet_ref": "64e9fd950c1645e968872c7f0b55a8421aa66c3daaea48793439616b8166ee02",
  "kernel_checksum": "188fbf4f74536221ba2b6b4207e6b96e3190187be61f52d61031de39ca7c42a7",
  "pinned_kernel_version": "512-kernel/1.3.2"
}
```

Before the fix, every kernel-identifier surface carried the build
fingerprint `188fbf4f…`; the one hash of record appeared nowhere in
the running code.

## Step 3 — AFTER: source-integrity verify, edited tree

Vendored kernel, same command:

```
512-kernel/1.3.3 8ee859e7171245a0d24a0a3b61e303cb632c5e33d9f748d1384b5aa385dfb909
OK — 11 files, 119761 bytes, all hashes match
```

Archive kernel, same command:

```
512-kernel/1.4.1 14b55acbb06c658bb4e77a2c4dac12f0425047adb8936ad0405165e43e7bf555
OK — 11 files, 121785 bytes, all hashes match
```

The value after the version is now the build fingerprint, reported
under its own name by the generator; it is the code's internal
self-check value only.

## Step 4 — AFTER: scripted bind receipt and identity readout, edited tree

Same capture method as Step 2, same inputs:

```
=== serviceIdentity() ===
{
  "service_display_name": "512 Handshake",
  "base_url": null,
  "base_url_state": "not_configured",
  "return_key_id": "512-handshake-return-1",
  "key_state": "not_provisioned",
  "public_key": null,
  "public_key_format": "ed25519-raw-32-base64url",
  "fingerprint": null,
  "fingerprint_words": null,
  "fingerprint_format": "sha256-raw-key-hex-first-16",
  "kernel_version": "512-kernel/1.3.3",
  "kernel_pin": "7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5"
}
=== compiled BindRecord (header fields) ===
{
  "schema": "512.bind-record/1",
  "kernel_version": "512-kernel/1.3.3",
  "kernel_checksum": "7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5",
  "worksheet_version": "512-worksheet/2.0.0",
  "worksheet_checksum": "64e9fd950c1645e968872c7f0b55a8421aa66c3daaea48793439616b8166ee02",
  "record_hash": "837ecd3a4b74cb441c95695bbca2efda56c5f6dbe3567182d62177dfbf50842c"
}
=== receiptOf(record) — the 512-Receipt ===
{
  "declaration_hash": "837ecd3a4b74cb441c95695bbca2efda56c5f6dbe3567182d62177dfbf50842c",
  "terms_hash": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "bound_at": "2026-10-04T12:00:00.000Z",
  "worksheet_ref": "64e9fd950c1645e968872c7f0b55a8421aa66c3daaea48793439616b8166ee02",
  "kernel_checksum": "7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5",
  "pinned_kernel_version": "512-kernel/1.3.3"
}
```

Identity, fresh record, and receipt all carry the one hash and
`512-kernel/1.3.3`. The fresh record's hash (`837ecd3a…`) is identical
to the fresh record compiled independently inside the D-1 proof
(Step 5) from the same inputs — the two captures cross-verify.

## Step 5 — D-1 proof (kernel-contracts suite, this PR)

The archive kernel (1.4.1) and the live kernel (1.3.3) loaded side by
side; the archive shape-validates and hash-verifies a fresh 1.3.3
record, and hash-verifies the genuine filed 1.3.2 record (api-server
fixture `agreement-826204a4.json`, bound 2026-11-15). Verbatim suite
result:

```
{"suite":"kernel-contracts.test.ts","status":"PASS","importedFilesByteIdentical":17,"foundationAssertions":64,"kernelVersion":"512-kernel/1.3.3","kernelChecksum":"8ee859e7171245a0d24a0a3b61e303cb632c5e33d9f748d1384b5aa385dfb909","archiveSha256":"7a2b3fc3ca5cfa606ada5df0e81d69061fe8e2f7008e1879981aca2b00393591","sourceIntegrity":"512-kernel/1.3.3 8ee859e7171245a0d24a0a3b61e303cb632c5e33d9f748d1384b5aa385dfb909\nOK — 11 files, 119761 bytes, all hashes match","d1Proof":{"freshRecordHash":"837ecd3a4b74cb441c95695bbca2efda56c5f6dbe3567182d62177dfbf50842c","filedRecordHash":"842d0cfebccd7a7fe180d10715291976598386d9406c113a3f7889fb53fd8929","filedShapeErrorsUnderArchive":["Field entity.legal_type is outside its declared enum."]},"source":"Original foundation archive with the authorized legacy scenarios and the 1.3.3 fingerprint-export renames amended in its temporary test copy, run against byte-identical imported 1.3.3 library; D-1 proof run against the archive 1.4.1 kernel and the genuine filed 1.3.2 fixture record"}
```

Declared remainder, on the face of the evidence: the archive's shape
validation of the filed record stops at exactly one error —
`Field entity.legal_type is outside its declared enum.` The filed
record's `entity.legal_type` is `Individual`, a value the archive
line's enum does not carry; the archive admits the record's
(1.3.2, `188fbf4f…`) pair and its worksheet, and its record hash
verifies (`842d0cfe…`). This is the same `CORE_FIELDS` difference
that makes the two lines' profile checksums differ. It is declared,
not closed, by this act; field definitions were not aligned.

## Step 6 — Suite results

Frontend suite (`artifacts/handshake`, the package's own test runner):
kernel-contracts PASS (above); `handshake.test.ts` PASS, 42
assertions; `acceptance.spec.ts` PASS (model-level, as labelled by
the suite itself); `demo-presets.test.ts` PASS, 72 assertions plus
handoff 16 and launch-answers 39.

Repository foundation suite
(`implementation/governance-kernel/tests/foundation-contracts.ts`,
66 assertions including the new one-hash checks), run standalone
against each kernel line:

```
{"target":"archive","checksumOnly":false,"kernelChecksum":"14b55acbb06c658bb4e77a2c4dac12f0425047adb8936ad0405165e43e7bf555","worksheetChecksum":"6219b02cdf0f4c09b01f6d52d0c465c0f78c507a1ce0ae599979a54741f2a171","assertions":66}
{"target":"vendored","checksumOnly":false,"kernelChecksum":"8ee859e7171245a0d24a0a3b61e303cb632c5e33d9f748d1384b5aa385dfb909","worksheetChecksum":"64e9fd950c1645e968872c7f0b55a8421aa66c3daaea48793439616b8166ee02","assertions":66}
```

API-server suites (`artifacts/api-server`, run per file with the
package's own test command and a dummy `DATABASE_URL`, because this
sandbox has no live Postgres and no generated acceptance artefacts):
`prime-identity.test.ts` 11/11 PASS; `identity-words.test.ts` 8/8
PASS; `handshake-return.test.ts` 55 PASS including the new one-hash
test (841ms), with the only failures being 4 reads of the gitignored
generated file `generated-artifacts/acceptance/v1-record.json`
(absent from any fresh clone, this one included) and 5 launch tests
receiving HTTP 500 from the absent database — both causes
environmental, present identically on the pristine tree, and neither
touching the hash change; `startup-return-key.test.ts` 12 failures,
all `ECONNREFUSED` to the absent database. The remaining files are
Per-file tallies for the rest: `agreement-canon.test.ts` 4 pass /
0 fail; `agreement-template.test.ts` 2 pass / 0 fail;
`official-details.test.ts` 6/6 PASS; `platform-registration.test.ts`
14/14 PASS; `standing-capacities.test.ts` 4/4 PASS;
`agreement-vko.test.ts` 5 pass / 4 fail (all `ECONNREFUSED`);
`headless-bind.test.ts` 12 pass / 11 fail (all `ECONNREFUSED` or the
HTTP-status assertions downstream of it); `launch-refusals.test.ts`
did not complete in this sandbox (database retries; its surfaced
failure in the combined run is the same database-bound pattern). No
failure in any file names a hash, a checksum, a kernel version, or a
validation error.

Typechecks: both kernel libraries typecheck clean; the api-server
typechecks clean (after the workspace library build, `tsc --build`);
the frontend typecheck shows one pre-existing error unrelated to
this change (`ReturnDeliveryStatus.tsx` — generated
`HandshakeArtifactKind` includes `vko`, the component's parameter is
typed `pdf | json`; present on main, in files this change does not
touch).

## Step 7 — Grep proof: the build fingerprints stay inside the code

Repo-wide search (excluding `node_modules`) for each successor build
fingerprint. The vendored fingerprint
`8ee859e7171245a0d24a0a3b61e303cb632c5e33d9f748d1384b5aa385dfb909`
appears in exactly two places: its definition in
`implementation/handshake/lib/kernel-512/src/source-manifest.ts`
(the generated manifest, consumed only by `verifyKernelIntegrity`),
and its labelled mention in the `512-kernel/1.3.3` row of
`implementation/INTEGRATING.md`. The archive fingerprint
`14b55acbb06c658bb4e77a2c4dac12f0425047adb8936ad0405165e43e7bf555`
appears in exactly two places: its definition in
`implementation/kernel-512/src/source-manifest.ts`, and its labelled
mention in the `512-kernel/1.4.1` row of `INTEGRATING.md`. Neither
value appears in any receipt, identity, check-receipt, or gate-output
code path; the new anti-recurrence tests assert the same at runtime
(a fresh record, a derived receipt, the check receipt, the gate
receipts, and the identity payload carry the one hash, and the
fingerprint value appears in none of them).

The retired 1.3.2 fingerprint `188fbf4f…` remains in kernel source
only where this change put it by design: the `LEGACY_KERNEL_CHECKSUMS`
lists and the legacy pair entries in each copy's `checks.ts` — the
mechanism that keeps pre-fix records verifiable exactly as filed.

## Release archives produced by this change

- `implementation/handshake/attached_assets/kernel-512-source-1.3.3_1798132230912.zip` — SHA-256 `7a2b3fc3ca5cfa606ada5df0e81d69061fe8e2f7008e1879981aca2b00393591`; contents verified byte-identical to `implementation/handshake/lib/kernel-512` (17 files), and the kernel-contracts suite asserts the same byte-identity and this SHA on every run.
- `implementation/handshake/attached_assets/kernel-512-source-1.4.1_1798132230912.zip` — SHA-256 `f405fa81bfbc09b748683ef7adf506f42b5f2897a4b94d451cc0b876e6c4b6c9`; contents verified byte-identical to `implementation/kernel-512` (17 files) at production time.

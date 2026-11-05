# Export note — kernel-512 release 1.3.1

**Filed:** 2026-11-05. This folder is the archive of record for the
kernel library at release **512-kernel/1.3.1**. It is not a workbench:
nobody edits the kernel here. New exports land on milestones, each
verified the same way. The 1.3.0 note is preserved as
`EXPORT-NOTE-1.3.0.md`; the 1.2.0 note as `EXPORT-NOTE-1.2.0.md`.

**Why this release exists.** Release 1.3.0 fixed the integrity
measurement (source-file bytes instead of runtime function-source
text), and its legacy support was half-built: the 1.2.0 checksum was
grandfathered (`LEGACY_KERNEL_CHECKSUMS`, "retained so records bound
under 1.2.0 remain verifiable"), but `validateBindRecordShape`
required `record.kernel_version` to equal the current version
exactly. The result, found on the 1.3.0 import into 512-Handshake
(2026-11-05): every 1.2.0 record was rejected with "Bind record
kernel version is unsupported" — its checksum accepted, its hash
valid, validation and growth blocked. A census of the affected
project found three such records, all synthetic test/scenario
fixtures; no real user's record was stranded. The defect was in the
release, not in the importing project, so the fix is here, at the
source of record — not a local patch in any consumer (a patched
`bind.ts` would fail this release's own disk verifier).

## What changed from 1.3.0

Three files. Everything else is byte-identical to the 1.3.0 filing.

- `src/schema.ts` — `KERNEL_VERSION` is now `512-kernel/1.3.1`.
- `src/checks.ts` — the 1.3.0 checksum joins
  `LEGACY_KERNEL_CHECKSUMS`, and a new `SUPPORTED_KERNEL_RELEASES`
  table names the releases whose records this kernel accepts, as
  exact (version, checksum) pairs: 1.2.0, 1.3.0, and the current
  release. The pre-1.2.0 legacy checksums stay checksum-only, exactly
  as they were under 1.2.0 — no pairs are invented for releases whose
  version strings are not on record.
- `src/bind.ts` — `validateBindRecordShape` accepts a record only
  when its (kernel_version, kernel_checksum) matches one pair in
  that table exactly, with the same rejection error otherwise. A
  known version carrying another release's checksum rejects, as does
  an unknown version carrying a legacy checksum.

The worksheet checksum is unchanged (`6219b02c…a171`). The seven
canonical checks, the gate, bind compilation, and the obligation
fold are untouched.

## The release

- **Version:** `512-kernel/1.3.1`
- **Kernel checksum (pin):**
  `6a644a7cd3e279efe4c77627b5c2bf381c5e3ce11f1341a6f67292265d104834`
- **Manifest:** 11 covered files, 116,557 bytes
  (`integrity/SHA256SUMS` carries the same table).
- **Release archive:** `kernel-512-source-1.3.1.zip`
  (layout `lib/kernel-512/`), SHA-256
  `ce42824abc62f723c85e20ae25440822ad82b8075821bd8120f6006f02fe1ae8`.
- **Superseded pins:** 1.3.0's `862a91ce…d1fd` is now a legacy pair
  (records bound under it remain validatable). The 2026-11-03
  reported checksum `b851d459…82d370` remains what it was:
  reported-but-unlocated, no artifact held, never an accepted pin.

Per-file SHA-256 of the covered source (recomputed on placement;
`node scripts/source-integrity.mjs verify` reproduces this check):

```
5fa9a54e20690be1137f7242541961b817a739931dc1ee6a6dc8e08c9966da8d  src/bind.ts
853be749036aaad57965dce7bb9703c7c9d6c12efc318a8989e6787934c84af2  src/canonical.ts
be55eaed76722338c9acb83e305efbcb1b5042f42890215b2e77dfc71853fac0  src/checks.ts
d02c28df2e3265cb828a2465db81737e5d2aa2a712cbc93c63abef7762d82e0f  src/commit-gate.ts
e170297dbe6588ae05f2dcacbbc22c04a2523266b9db2754f8f9cd5c3f217b92  src/index.ts
e713b1ce62f1f2d68201357da9b9c74b64e61617796d605f7044762aad7a7094  src/obligation-ledger.ts
cc7718096a63e536f595f8c002329773121dc4c120e5d5dcad5e4249efc25ae8  src/profiles.ts
a68ac50ded463f80df80a5119ebe03ff68726e7604928e2648c2d1740d4069f1  src/record-hash.ts
3b8a1284c741af50ea32b7c6a9963dad005f58094fed612c9d41449a5c82bfeb  src/schema.ts
52b5b11164ec35d925893b810f4d6c2badc7457c6725a3854f86ec8b30dd2b79  src/types.ts
ba9515c0c920f20121e289183676777d5118eaa219b0ad9ed7e9cae382a9132a  src/worksheet.ts
```

`src/source-manifest.ts` is the manifest carrier (per-file hashes +
the kernel checksum); it is generated, and it is not itself a covered
file — a file cannot carry its own hash. Carrier tampering is caught
two ways: the verifier script recomputes every carried value from
disk, and consumers hold the pin externally and compare against it.

## Verification (2026-11-05, on the built bytes)

- Baseline discipline: before any edit, the unmodified 1.3.0
  staging reproduced its own pin under this build environment and
  passed the foundation suite — the environment was proven against
  the release of record first, so a later mismatch could not be
  blamed on the bench.
- `scripts/source-integrity.mjs verify` — OK: 11 files, 116,557
  bytes, computed checksum equals the pin.
- Foundation contract tests (`../governance-kernel/tests/`) — 64
  assertions pass, properly invoked (see the correction below).
- Typecheck — strict `tsc` over the library sources passes.
- Runtime `verifyKernelIntegrity()` — ok in a stock tsx runner and
  in a minified esbuild production bundle executed in Node, same
  checksum in both. (The bundle is the environment class that
  defeated 1.2.0.)
- Legacy-pair regression suite (7 checks, all pass): a record
  carrying the genuine 1.2.0 pair validates; a record carrying the
  genuine 1.3.0 pair validates; mismatched pairs reject in both
  directions (1.2.0 version + current checksum; current version +
  1.2.0 checksum); an unknown version with a legacy checksum
  rejects; growth — a new record compiled under 1.3.1 with
  `prior_record_hash` set from a 1.2.0 record — compiles and
  validates.
- Tamper test — one byte appended to `src/bind.ts`: the verifier
  rejects, naming the file.
- Re-import — the release archive extracted to a fresh directory
  verifies OK at the same checksum.

**Correction (2026-11-05, same day).** As first filed, this section
claimed the foundation suite passed. That claim rested on a harness
error: the suite file was loaded but its entry point was never
invoked, so zero assertions ran. Properly invoked against this
release, the suite failed at one assertion — "existing bind records
using the previously pinned kernel checksum remain shape-valid" —
which constructs a hybrid record (the current version string
carrying a pre-1.2.0 checksum): a record no kernel ever produced,
valid under the old semantics only because the version check
compared against current. At the operator's direction, the
assertion was amended to the genuine legacy scenario — a record
carrying release 1.2.0's own version-and-checksum pair — with the
hybrid added as an explicit reject case. The amended suite passes
64 assertions against this release; against release 1.3.0 it fails
at exactly the genuine-pair check, which is the defect this release
fixes. The kernel code in this release is unchanged by the
amendment; only the test and this note moved.

One check is deliberately left as a consumer-side acceptance gate,
stated plainly: the regression records above were compiled fresh and
re-labelled, with hashes recomputed as a real 1.2.0 record's hash was
computed. The original 1.2.0 fixture captured by the 512-Handshake
project (`legacy-fixture-1.2.0.json`, record hash `ec1800cd…5d`,
file SHA-256 `06f53b22…2d4`) is re-run against this release as an
acceptance step of that project's re-import, and its result belongs
to that report.

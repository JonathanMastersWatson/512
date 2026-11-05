# Export note — kernel-512 release 1.3.0 (rebuilt)

**Filed:** 2026-11-05. This folder is the archive of record for the
kernel library at release **512-kernel/1.3.0**. It is not a workbench:
nobody edits the kernel here. New exports land on milestones, each
verified the same way.

**Why this is a rebuild.** A 1.3.0 release was first produced on
2026-11-03 (builder report with proof: checksum
`b851d459c8f115a34f11db81914bd004058508b3917e3c72a85da8903822d370`,
manifest 12 files / 116,362 bytes), but its archive was never located
in the repo, in the reference projects, or in the operator's agent's
storage when the filing came due. Rather than file a release nobody
could produce, 1.3.0 was **rebuilt on 2026-11-05 from the verified
1.2.0 export** in this folder (every file checked against the 1.2.0
export note's per-file hashes before any edit — 13/13 matched). The
rebuilt release is the release of record from this filing forward.
The 2026-11-03 checksum `b851d459…` is recorded here as reported-but-
unlocated: no artifact answering to it is held, and it must not be
entered into a consumer's pin registry as an accepted pin. (A pin is
only worth anything with the artifact that measures to it.)

## What changed from 1.2.0

Only the integrity measurement, plus the version string:

- `src/schema.ts` — `KERNEL_VERSION` is now `512-kernel/1.3.0`.
- `src/checks.ts` — the kernel source manifest now measures
  **source-file bytes**: each covered file's byte size and SHA-256,
  computed from the files on disk by `scripts/source-integrity.mjs`
  at release time and carried in `src/source-manifest.ts`. The
  kernel checksum is the canonical hash of
  `{ files, kernel_version, measurement }` — a pure function of that
  data, identical in every environment. Release 1.2.0 hashed the
  runtime source text of the check functions, which changes shape
  with the transpiler/bundler; see `EXPORT-NOTE-1.2.0.md` for the
  three measurements of identical 1.2.0 bytes and the production
  failure that made this fix necessary.
- Self-verification's second half is preserved without source text:
  the check sets handed to the kernel are compared **by reference
  identity** to the kernel's registered sets. A substituted check
  function fails self-verification (`kernel_checksum`) before any
  check runs — the same protection 1.2.0's source measurement gave,
  by a mechanism that does not depend on the environment.
- The 1.2.0 checksum `b80d0c7b…e1427cbb` moved to
  `LEGACY_KERNEL_CHECKSUMS`, so records bound under 1.2.0 remain
  verifiable.

**Nine of the eleven covered files are byte-identical to the 1.2.0
export** (their hashes below match the 1.2.0 note exactly). The
seven canonical checks, the gate, bind, and the obligation fold are
untouched; the worksheet checksum is unchanged
(`6219b02c…a171`). Out of scope, recorded plainly: the gate's and
obligation ledger's *internal* manifests (check-version hashes
inside gate artifacts) still use function-source text; those hashes
are produced and verified within a single runtime and do not carry
the kernel's release identity.

## The release

- **Version:** `512-kernel/1.3.0`
- **Kernel checksum (pin):**
  `862a91cebca4201cc67270c6144cba9c4a7cd797d2c5e02604daa2bae3f2d1fd`
- **Manifest:** 11 covered files, 115,183 bytes
  (`integrity/SHA256SUMS` carries the same table).
- **Release archive:** `kernel-512-source-1.3.0.zip`
  (layout `lib/kernel-512/`), SHA-256
  `6c338d936a9f4d6926c7c68e7592dcee6c51f48761e0920549807d3986a67fad`.

Per-file SHA-256 of the covered source (recomputed on placement;
`node scripts/source-integrity.mjs verify` reproduces this check):

```
20615af649c07f37bc63fe3e4a3139b9b5a99b1752afbe9183bf4c476d45ac8c  src/bind.ts
853be749036aaad57965dce7bb9703c7c9d6c12efc318a8989e6787934c84af2  src/canonical.ts
3868b0192cfd108a7173b7174cbf4eeb0fa1cb7929d60fabd4e99563ed34fb2e  src/checks.ts
d02c28df2e3265cb828a2465db81737e5d2aa2a712cbc93c63abef7762d82e0f  src/commit-gate.ts
e170297dbe6588ae05f2dcacbbc22c04a2523266b9db2754f8f9cd5c3f217b92  src/index.ts
e713b1ce62f1f2d68201357da9b9c74b64e61617796d605f7044762aad7a7094  src/obligation-ledger.ts
cc7718096a63e536f595f8c002329773121dc4c120e5d5dcad5e4249efc25ae8  src/profiles.ts
a68ac50ded463f80df80a5119ebe03ff68726e7604928e2648c2d1740d4069f1  src/record-hash.ts
d1813b9f64944a90a7f35b007ad8fcf71106c497ba1aa13cfa02af1ceb3b3d18  src/schema.ts
52b5b11164ec35d925893b810f4d6c2badc7457c6725a3854f86ec8b30dd2b79  src/types.ts
ba9515c0c920f20121e289183676777d5118eaa219b0ad9ed7e9cae382a9132a  src/worksheet.ts
```

`src/source-manifest.ts` is the manifest carrier (per-file hashes +
the kernel checksum); it is generated, and it is not itself a covered
file — a file cannot carry its own hash. Carrier tampering is caught
two ways: the verifier script recomputes every carried value from
disk, and consumers hold the pin externally and compare against it.

## Verification (2026-11-05, on the filed bytes)

- `scripts/source-integrity.mjs verify` — OK: 11 files, 115,183
  bytes, computed checksum equals the pin.
- Runtime `verifyKernelIntegrity()` under a stock tsx runner —
  ok, computed `862a91ce…`.
- Same, in a minified esbuild production bundle executed in Node —
  ok, same checksum. (This is the environment class that defeated
  1.2.0.)
- Same, in a browser-like sandbox (IIFE bundle, WebCrypto only) —
  ok, same checksum.
- Foundation contract tests (`../governance-kernel/tests/`) —
  63/63 assertions pass, including both substitution tests (a
  replaced bind check and a replaced gate check each fail
  self-verification before anything evaluates).
- Tamper tests — one byte appended to `src/bind.ts`: verifier
  rejects, naming the file. One character altered in the manifest
  carrier: verifier rejects, and runtime self-verification returns
  the honest `kernel_checksum` failure.
- Re-import — the release archive extracted to a fresh directory
  verifies OK at the same checksum.
- Typecheck — strict `tsc` over the library sources passes.

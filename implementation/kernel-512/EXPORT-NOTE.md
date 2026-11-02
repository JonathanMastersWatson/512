# Export note — kernel-512 reference build

**Exported:** 2026-11-02, from the reference build (Replit project
"512 Executable Governance Kernel"), archive `512-kernel-source.zip`
packed by that project's builder at the operator's instruction and
placed here unmodified. This folder is the archive of record for the
kernel library. It is not a workbench: nobody edits the kernel here.
New exports land on milestones, each verified the same way.

## Contents

- `src/` — the library source, byte-identical to the export.
- `package.json`, `tsconfig.json` — as exported.
- `README.library.md` — the library's own README, as exported.
- `README.md` — this repo's orientation document for the folder.
- The foundation contract tests that exercise this library live at
  `../governance-kernel/tests/foundation-contracts.ts`, with the
  test-support files they import under `../governance-kernel/src/`,
  mirroring the reference build's layout.

Build artifacts from the export (`dist/`, `tsconfig.tsbuildinfo`) were
not committed; the source is the record. The original archive is
retained by the operator's agent outside the repo.

## Verification

Per-file SHA-256 of the exported source (recomputed on placement;
every placed file matched the archive byte for byte):

```
20615af649c07f37bc63fe3e4a3139b9b5a99b1752afbe9183bf4c476d45ac8c  src/bind.ts
853be749036aaad57965dce7bb9703c7c9d6c12efc318a8989e6787934c84af2  src/canonical.ts
a50f00c5f3db30f06ea359cb0619082573681cca8f4bff11316dd41b548f526e  src/checks.ts
d02c28df2e3265cb828a2465db81737e5d2aa2a712cbc93c63abef7762d82e0f  src/commit-gate.ts
e170297dbe6588ae05f2dcacbbc22c04a2523266b9db2754f8f9cd5c3f217b92  src/index.ts
e713b1ce62f1f2d68201357da9b9c74b64e61617796d605f7044762aad7a7094  src/obligation-ledger.ts
cc7718096a63e536f595f8c002329773121dc4c120e5d5dcad5e4249efc25ae8  src/profiles.ts
a68ac50ded463f80df80a5119ebe03ff68726e7604928e2648c2d1740d4069f1  src/record-hash.ts
4baa273a3b44304afa295a47c9f5390da7323af632703f72397b6750133e920a  src/schema.ts
52b5b11164ec35d925893b810f4d6c2badc7457c6725a3854f86ec8b30dd2b79  src/types.ts
ba9515c0c920f20121e289183676777d5118eaa219b0ad9ed7e9cae382a9132a  src/worksheet.ts
745f3122a974681878e498b272a3dfa70f81084b4aeaf6cdadeaaa349c725fc4  package.json
642da53db6c9bcb02b4407b843288dc724fb8d7a46917e1f50dd3f4fed49e6e4  tsconfig.json
```

The `KERNEL_CHECKSUM` constant in `src/checks.ts` is
`b80d0c7b0e6c71bfefcfc50ad43979290c2d198c74abd0d652492416e1427cbb`.

**Integrity measurement — read this before citing a verification
result.** `verifyKernelIntegrity()` hashes the *runtime source text of
the check functions* (see `buildKernelSourceManifest` in
`src/checks.ts`), so its result depends on the transpiler/bundler that
produced the running code, not only on these bytes:

- Run inside the reference build's own environment (2026-11-02):
  `ok: true`, computed `b80d0c7b…e1427cbb` — matches the pin.
- Run out-of-environment against this export under a stock TS runner
  (2026-11-02): `ok: false`, computed
  `a8b9ff176d89cf07f5e0f9315d6a6cdd7904e5633e2f2e339246ebd7fa284503` —
  the transpiled function sources differ, so the measurement differs.
- The reference web app's production build has shown "evaluator
  verification unavailable: local kernel integrity check failed"
  since first deployment — the same environment sensitivity, observed
  in the field.

Conclusion recorded with the export: the measurement is
environment-sensitive by construction. Byte identity of the source
(the table above) is the transport guarantee; a verification result
is meaningful only together with the environment that produced it.

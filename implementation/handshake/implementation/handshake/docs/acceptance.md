# 512 Handshake — acceptance evidence

## Status

**Kernel upgraded to the operator-approved 1.3.0 release; acceptance evidence is incomplete.**

## Kernel upgrade — 2026-11-05

The operator explicitly chose the newly uploaded release despite its fingerprints differing from those previously quoted.

- ZIP: `attached_assets/kernel-512-source-1.3.0_1793887164836.zip`
- ZIP SHA-256: `6c338d936a9f4d6926c7c68e7592dcee6c51f48761e0920549807d3986a67fad`
- Declared version: `512-kernel/1.3.0`
- Approved kernel checksum: `862a91cebca4201cc67270c6144cba9c4a7cd797d2c5e02604daa2bae3f2d1fd`
- Release source-integrity verifier: PASS, 11 covered files, 115,183 bytes.
- All 17 imported release files: byte-identical to ZIP entries. The manifest carrier is the twelfth TypeScript source file; it is not itself one of the 11 measured files.
- Original foundation module, unchanged, run against 1.3.0: 63 assertions passed.
- Service suite: 38 assertions passed.
- Model acceptance scenario: passed; not browser-interaction evidence.
- Whole-project typecheck: passed.
- Production build, including the source-byte verification gate: passed.
- The actual compiled `checkIntegrity()` dependency closure was extracted from `/assets/index-CJ0QD0Vv.js` and executed: `ok: true`, computed and expected both the approved checksum above. This is compiled-bundle evidence, not a deployed-page check.
- Running preview screenshot: `generated-artifacts/kernel-1.3.0/preview-kernel-pass.jpg`; Kernel PASS, no STOP banner.
- Publishing: not performed. Deployed acceptance for this release: UNVERIFIED.

### Known compatibility failure — not hidden by passing suites

Before replacement, a synthetic 1.2.0 fixture was bound and verified using the original library. After replacement:

- Its original canonical hash still verifies.
- Its record and payload were not rewritten.
- Both library validation and the app's record verification fail with **`Bind record kernel version is unsupported.`**
- Growing from it fails with **`The previous record does not verify.`**

The supplied 1.3.0 `src/bind.ts` requires `record.kernel_version === KERNEL_VERSION`, even though the older checksum appears in the supported checksum list. The imported library remains byte-identical; no validator bypass, payload rewriting, or automatic migration has been added.

**Upgrade installed; not declared publish-ready because legacy-record validation/growth is blocked.** Resolving this requires a corrected authorized release or a separately authorized compatibility approach.

Current logs, compiled-bundle evidence, compatibility observations, screenshot, and exact file reconciliation are in the ignored `generated-artifacts/kernel-1.3.0/` evidence directory. Earlier fixture payloads and screenshots in the original evidence bundle remain historical, not fresh 1.3.0 browser-walk evidence.

The initial desktop and mobile screens have been visually checked. The completed browser walkthroughs required by the brief have not been captured. The distinctions below are intentional: a passing logic scenario is not a screenshot of a user completing the flow.

## Kernel provenance and fence

Library source: `kernel-512-source-1.3.0_1793887164836.zip`. Original foundation test sources still come from `0_512-kernel-source_1793654251040.zip`, because the new ZIP contains the library only.

All 17 release source/configuration/documentation/tooling files were compared byte-for-byte with their archive entries. No generated `dist` declarations or archived build-cache files were imported as source.

Actual self-verification passes with:

`862a91cebca4201cc67270c6144cba9c4a7cd797d2c5e02604daa2bae3f2d1fd`

The live frontend computes integrity on startup and disables input/binding on failure. Binding computes it again. The screenshot shows the live **Kernel PASS** state; it is not a hardcoded success badge.

## Checks performed

| Check | Result | Evidence boundary |
|---|---|---|
| Imported library bytes | PASS: 17 files identical | Direct comparisons with approved 1.3.0 archive bytes |
| Original foundation-contract module | PASS: 63 assertions | Original module and dependencies extracted temporarily; no source edits |
| Service logic | PASS: 38 assertions | Core completion, canonical choices, explicit sweep, invalidation, 39-field binding, sensitive identifiers, terms fingerprints, growth, tampering |
| Model acceptance scenario | PASS | Core-only v1 → two added details (one answered, one declined) → v2 |
| Whole-project typecheck | PASS | Root `pnpm run typecheck`, including app and test sources |
| Running preview | PASS at initial screen | Current desktop capture shows Kernel PASS; earlier desktop/mobile captures are historical |
| 1.2.0 record validation/growth under 1.3.0 | FAIL | Hash remains correct; release validator rejects the earlier kernel-version string |
| Complete browser walkthrough screenshots | UNMET | Not captured |
| Browser downloaded-file → visible Door 2 helper | UNMET | Function-level download-byte evidence is supplied separately |
| Original API/esbuild graph-parity runner | UNMET | Not included in archive |

The test command may print a Vite HMR-port warning from its middleware-only harness. It does not affect the assertions or the application workflow; the three suites exit successfully.

## Declared shape and explicit consent

- 10 core menu fields.
- 28 optional menu fields: I 13, II 4, III 2, IV 2, V 3, VI 4.
- The canonical `entity.human_contact` slot is supplied by the relocated panel-VI email, disclosed in the interface. It is not an invisible sweep entry or an additional question.
- Never-added fields are absent from the draft answers and do not block panels.
- Review lists every never-added menu field. Only the declarant's explicit checkbox-plus-button act confirms that exact list.
- Binding constructs all 39 canonical fields: answered core/added fields, individually declined additions, and individually null fields from the confirmed sweep.
- Sweep consent, added-field identifiers, and declaration version are recorded inside the existing onboarding evidence reference, so they are covered by the canonical payload hash without introducing new bound fields.
- Editing answers or changing the sweep list invalidates its confirmation. Changing generated-terms source answers also invalidates the terms fingerprint.
- Depth counts added details only, never sweep entries.

## Terms and local evidence

Door 1 generates editable terms from completed source panels. Confirmation hashes the exact UTF-8 text. Download creates a Blob from those exact encoded bytes. Any subsequent text edit clears confirmation and its fingerprint.

Door 2 accepts an existing public address/version/hash and supplies the same text/file SHA-256 helper. The service does not host terms or pretend the supplied address has been independently fetched.

The evidence file named `generated-terms-v1.0.txt` is a **test-fixture document**, not a real bound declaration by the project owner. Its bytes were obtained from the actual download function using a captured Blob; the actual shared file-hash helper and a separate file SHA-256 are compared. This is function-level evidence, not a browser walkthrough.

`v1-payload.txt` and `v2-payload.txt` are exact canonical model-fixture payloads. Their corresponding records and metadata are retained in the evidence directory. Their hashes are recomputable from the payload file bytes.

## Visual evidence supplied

- `panel-I-desktop.jpg`: actual running app, 1600×1100.
- `panel-I-mobile.jpg`: actual running app, 430px wide, full-page capture.

These original captures show only initial panel I. The upgrade's separate `preview-kernel-pass.jpg` shows the current initial screen with 1.3.0 active. No completed declaration or bound-state screenshot is claimed.

## File-list reconciliation

Before implementation, the app files were reported as moving beneath `artifacts/handshake/` for a runnable preview. The platform-created scaffold and `artifact.toml` registration were reported separately. `.replitignore` and ignored `generated-artifacts/` evidence storage were reported before their changes.

The reconciliation output inventories:

1. Deliberate application/library/test/documentation edits from the acknowledged file list, with the reported app-directory mapping.
2. Platform-generated scaffold files.
3. Platform-managed conversation-asset relocation, if present in Git's diff.

Both tracked `git diff --name-only` and untracked `git ls-files --others --exclude-standard` are included. A tracked diff alone would omit new source files. No claim is made that the original unamended root-path list is literally identical to platform-generated Git output.

## Reproduce

```text
pnpm run typecheck
pnpm --filter @workspace/handshake test
node lib/kernel-512/scripts/source-integrity.mjs verify
PORT=22982 BASE_PATH=/ NODE_ENV=production pnpm --filter @workspace/handshake build
```

The foundation test checks the approved new ZIP fingerprint and release bytes, invokes its source-integrity verifier, and runs the original contract module from the earlier application archive against the new library in a temporary directory. The original buy-side fixtures are test dependencies only, not app features.

See `not-done.md` for all intentional V1 exclusions and every unmet acceptance item. No extra tasks have been queued, and this upgrade has not been published.

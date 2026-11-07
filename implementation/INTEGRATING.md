# Integrating 512 into an existing platform

**Status:** Current. Written for a developer who already runs a
platform — an exchange, a marketplace, an agent host, a publishing
system — and wants 512 declarations and binding inside it.
It assumes you have read `README.md` (one kernel, two builds) and
`kernel-512/README.library.md` (what the kernel does and does not do).

State labels in this page follow the repo's honesty rule: a claim is
marked with the environment it was actually proven in. Kernel release
1.4.0 is filed in `kernel-512/` — see "Kernel pins" below
before you build against it.

---

## The framework

An integration is built in layers. Each layer has one job, and the
layers meet only at the contracts named here — so you can replace any
layer (including the example) without touching the law underneath.

| Layer | What it is | What it owns |
|---|---|---|
| **Kernel** | The `kernel-512/` library, imported whole at a pinned release. | The seven invariants, the canonical fields, binding, the gate. Nothing else re-implements it. |
| **Contract** | The launch and return agreements between a platform and a declaration service. | Launch: values pushed at session start. Return: the seven fields read off the bound record. Definitions are by release; values are by push. |
| **Example** | **512-Handshake**, the basic declaration service, uploaded in this repo as the worked example (see below). | A complete, minimal demonstration of the contract, end to end. |
| **Your adapter** | The code in *your* platform that launches sessions, supplies launch values, receives returns, and stores them against accounts. | Your accounts, your data, your storage. It never holds kernel code of its own. |
| **Witness** | An independent record layer under the agreement layer (reference: CVS). | Receipts for binds, acceptances, and refusals. It records decisions; it never makes them. |

Build order follows the layers: pin the kernel, settle the contract,
read the example, then write your adapter against both.

---

## The two integration shapes

There are two ways to put 512 inside your platform. Pick by how much
of the declaration surface you want to own.

### A. Embed the kernel library

Import `kernel-512/` whole, at a pinned release, into your own
service. Your application collects declarations (your UI, your
accounts, your storage) and calls the library to validate, bind, and
evaluate. The kernel is a pure library: no I/O, no network, no
fetching — your platform supplies every input and owns every side
effect.

This is the shape if you want the declaration flow inside your own
product, under your own brand, with no external service in the loop.

### B. Call a declaration service

Launch a declaration session in a running 512 surface — the reference
service is **512-Handshake** (see `PLATFORMS.md`) — with the values
your platform already holds pushed in at launch, and receive the bound
record back when the user binds. Your platform never re-asks the user
for data it already has; it asks only for missing facts and human
judgments, and the user reviews and accepts prefilled values rather
than re-entering them.

This is the shape if you want the smallest honest door: the service
carries the seven panels, the read-back, and the bind; you carry the
launch values and the returned record.

Both shapes produce the same canonical `BindRecord`. A declaration
bound through a service is the same record the embedded library
compiles — same fields, same hashes, same gate.

---

## The worked example — 512-Handshake

512-Handshake is uploaded in this repository as the example
integration: the smallest complete service built on the contract
above. It is the example *because* it is small — the full Governance
Platform demonstrates the same contract, but its complete field
surface buries the contract under the desk. In the Handshake, every
piece of the framework is visible in one short flow:

- **Launch with pushed values.** A connected platform launches a
  declaration session with its values carried in at launch (the
  `platform_bundle` parameter, written by the pushing platform's
  server — there is no user-facing loader). The user reviews and
  accepts prefilled values; nothing the platform already holds is
  re-asked.
- **Definitions by release.** The platform's extra fields exist in
  the service only as a versioned profile registration in the kernel
  library. Platforms push *values* at runtime, never definitions.
- **The declaration itself.** Seven panels, the core answers on the
  table, every other canonical field in an add-detail drawer, a
  plain-language read-back at review, and an explicit bind. Depth is
  labelled on the record: `HANDSHAKE` core-only, `CORE + N` with
  added fields.
- **The return.** On bind, the seven return fields (next sections)
  are read off the bound record for the launching platform to store.
- **The holder's copy.** A bound declaration downloads as an
  agreement PDF carrying the record hash and the terms fingerprint —
  a rendering of the record, never an input to it.

**State, honestly:** the service's description and export state live
in `PLATFORMS.md` and `handshake/README.md`. The reference build
imported kernel 1.3.1 on 2026-11-05, was published, and passed full
deployed acceptance the same day (integrity at the pin, walkthrough,
terms round trip, bind-grow-bind with the hash chain, persistence
across reload); its source export into this repo is still owed
before the December 5 seal. Kernel 1.4.0, filed 2026-11-07, awaits
the reference build's import. The contract this example demonstrates
does not depend on that state — but this page does not pretend an
import has landed before it has.

---

## Kernel pins — your phone book

A kernel release is identified by a **(version, checksum) pair**. The
checksum is the release's own integrity measurement, established from
the release's source bytes before any bundling.

Your platform keeps a **registry of accepted kernel pins** — a phone
book. When a declaration or a bound record arrives claiming a kernel
version, you look the pair up in your book:

- Pair present → the record was bound under a kernel you accept.
- Pair absent or mismatched → refuse the record, and receipt the
  refusal the same way you receipt an acceptance.

Three rules keep the book honest:

1. **Never take a pin from the service you are checking.** A pin is
   only worth anything because the *other* party holds it. Take pins
   from the release of record — this repository, and after the
   December 5, 2026 seal, from the sealed archive state whose hash is
   anchored outside the repo — never from a value the checked service
   reports about itself.
2. **Old pins stay in the book.** A pin is retired by marking it
   historical, never by deleting it. Receipts and records bound under
   an old release must remain verifiable for as long as they exist.
3. **Import a release whole; never adjust a pin to match your
   environment.** If a faithful copy fails its check in your
   environment, that is a defect to report against the release, not a
   reason to re-pin locally. (Release 1.2.0 is the standing example —
   see its `EXPORT-NOTE.md`.)

### Pins of record

| Version | Checksum (SHA-256) | State |
|---|---|---|
| 512-kernel/1.2.0 | `b80d0c7b0e6c71bfefcfc50ad43979290c2d198c74abd0d652492416e1427cbb` | **Historical.** Its integrity measurement reads runtime function-source text and is environment-sensitive: the same bytes measure `a8b9ff17…` under a stock TS runner and `a1a8c007…` in a production bundle. Do not build new integrations on it, and never re-pin anything to a bundle-measured value. Its export note is preserved at `kernel-512/EXPORT-NOTE-1.2.0.md`. |
| 512-kernel/1.3.0 | `b851d459c8f115a34f11db81914bd004058508b3917e3c72a85da8903822d370` | **Reported 2026-11-03, artifact not located.** A release with this checksum was reported with a proof report, but the archive was never found in the repo, the reference projects, or storage. **Do not accept this pin** — a pin is only worth anything with the artifact that measures to it. Superseded by the rebuilt 1.3.0 below. |
| 512-kernel/1.3.0 (rebuilt 2026-11-05) | `862a91cebca4201cc67270c6144cba9c4a7cd797d2c5e02604daa2bae3f2d1fd` | **Superseded by 1.3.1.** Rebuilt from the verified 1.2.0 export: nine of eleven covered files byte-identical; the change is the measurement (source-file bytes: 11 files, 115,183 bytes) and the version string. Verified at filing: disk verifier, stock tsx runner, minified production bundle, browser-like sandbox — the same checksum in all of them — plus 63/63 foundation contract assertions and tamper rejection. Release archive `kernel-512-source-1.3.0.zip`, SHA-256 `6c338d936a9f4d6926c7c68e7592dcee6c51f48761e0920549807d3986a67fad`. Its legacy support was half-built — old records' checksums accepted, their version strings rejected — which is why 1.3.1 exists; as a named pair under 1.3.1 its records remain validatable. Its export note is preserved at `kernel-512/EXPORT-NOTE-1.3.0.md`. |
| 512-kernel/1.3.1 | `6a644a7cd3e279efe4c77627b5c2bf381c5e3ce11f1341a6f67292265d104834` | **Superseded by 1.4.0; legacy pair.** The legacy-pair fix: a bind record is accepted only when its (version, checksum) pair matches a named release exactly — 1.2.0, 1.3.0, or current — so records bound under earlier releases validate and grow again, while mismatched pairs and unknown versions still reject. Verified at filing: disk verifier (11 files, 116,557 bytes), foundation contract suite (64 assertions, as amended 2026-11-05 — see the export note's correction), strict typecheck, minified production bundle at the same checksum, tamper rejection, and a 7-check legacy-pair regression suite. Release archive `kernel-512-source-1.3.1.zip`, SHA-256 `ce42824abc62f723c85e20ae25440822ad82b8075821bd8120f6006f02fe1ae8`. Its export note is preserved at `kernel-512/EXPORT-NOTE-1.3.1.md`. |
| 512-kernel/1.4.0 | `694543c560f5e6f9c8f7589159060c16ba40e64b4fa6b0d59f436373f29b76f7` | **Release of record, filed in this repo** (`kernel-512/`, see its `EXPORT-NOTE.md`). The vex-prime registration release: the platform profile registration ships in the kernel itself (additions-only to `profiles.ts` — eight `vex.*` fields, all DEEP, and the `vex-prime` v1.0 profile entry), because under the source-byte measurement a consumer-side registration would move the pin. Verified at filing: disk verifier (11 files, 117,909 bytes), foundation contract suite (64 assertions, entry point invoked), strict typecheck, minified production bundle at the same checksum, tamper rejection, a 9-check legacy-pair regression suite (genuine 1.2.0 / 1.3.0 / 1.3.1 pairs validate), and vex-prime registration checks — a fixture-valued record bound under `vex-prime` validates, a wrong profile checksum rejects, and the strip test (same answers minus the `vex.*` fields) validates under `512-generic`. The pre-existing profiles' checksums are byte-identical to 1.3.1's — the addition moved nothing existing. Release archive `kernel-512-source-1.4.0.zip`, SHA-256 `bd1cc46daffd6a78f7e5bd06cef62bb6a63e9e9f6f7160a11a13d5b86a08bab6`. |

Every entry your platform adds to its own phone book should record
where the pin came from and when — the provenance is part of the
entry.

### Release 1.4.0 — references and sources

Everything claimed about the release of record can be checked from
these sources, in this repo and in the release archive:

- **The library itself** — `kernel-512/` (sources in `kernel-512/src/`;
  the manifest carrier is `src/source-manifest.ts`, which holds the
  per-file hashes and the kernel checksum).
- **The export note** — `kernel-512/EXPORT-NOTE.md`: provenance,
  what changed from 1.3.1 and why, the per-file SHA-256 table, and
  the verification record (environments checked, tamper tests).
  The 1.3.1 note is preserved at `kernel-512/EXPORT-NOTE-1.3.1.md`;
  the 1.3.0 note at `kernel-512/EXPORT-NOTE-1.3.0.md`; the 1.2.0
  note, with the original fault measurements, at
  `kernel-512/EXPORT-NOTE-1.2.0.md`.
- **The hash table** — `kernel-512/integrity/SHA256SUMS`: the same
  per-file table in machine-checkable form.
- **The verifier** — `kernel-512/scripts/source-integrity.mjs`:
  run `node scripts/source-integrity.mjs verify` inside the library
  folder to recompute every carried value from disk and compare it
  against the pin.
- **The release archive** — `kernel-512-source-1.4.0.zip`,
  SHA-256 `bd1cc46daffd6a78f7e5bd06cef62bb6a63e9e9f6f7160a11a13d5b86a08bab6`
  (layout: `lib/kernel-512/`). Extract it anywhere and the verifier
  above reproduces the same checksum from the extracted bytes.
- **The contract tests** — `governance-kernel/tests/`: the foundation
  assertions (64/64 at filing) that state what the kernel guarantees,
  including the substitution tests — a replaced check fails
  self-verification before anything evaluates.
- **The specification** — `512-core/`: the normative spec the code
  answers to. Where code and spec disagree, the spec governs.

---

## The return contract (service shape)

When a declaration service binds a record for your platform, it
returns a small, fixed set of fields. The return is a **presentation
mapping over the bound record, not a kernel object** — every value is
read off the record the kernel compiled.

| Return field | Source on the bound record | Meaning |
|---|---|---|
| `declaration_hash` | `record.record_hash` | Hash of the bound declaration record. The identity of what was agreed. |
| `terms_hash` | `record.attestations.onboarding.terms_hash` | Fingerprint of the exact terms version the declarant accepted. A changed terms hash does not inherit an earlier acceptance. |
| `bind_reference` | the record's bind identifier | The handle your platform files the return under, and quotes back in any later exchange about this declaration. |
| `profile_id` | the record's profile reference | Which registered profile (field-definition set) the declaration was compiled under. |
| `profile_version` | the record's profile version | The version of that profile. Definitions are by release: a profile's field definitions exist only as a versioned registration, never as values pushed at runtime. |
| `pinned_kernel_version` | `record.kernel_version` | The kernel release that compiled the record. Look the (version, checksum) pair up in your phone book. |
| `definition_hash` | `record.profile_checksum` | Checksum of the profile's definitions, so a later reader can prove which definitions the record was judged against. |

Two integration rules:

- **Store the return; don't re-derive it.** File the seven values in
  the account's record exactly as returned. Later checks compare
  against these stored values, not against a recomputation.
- **Agree the field names before you wire.** Integrations in the
  field have used `bound_at` / `worksheet_ref` in the
  `bind_reference` slot's neighbourhood. Names are part of the
  contract between you and the service: settle the exact set,
  character for character, in writing, before building the receiver —
  and refuse returns whose field set does not match what was agreed.

Declines and denials are returns too. A declaration the user declines,
or a record your phone book refuses, gets the same receipting as a
successful bind — the refusal is part of the history, not an error to
hide.

---

## The witness seam

The kernel **does not witness anything**. It compiles records and
evaluates proposals; it does not write to an external ledger, and a
local gate result is not a receipt. Witnessing is a separate layer
that sits *under* the agreement layer:

- Your platform emits events — declaration bound, gate evaluated,
  return accepted, return refused — to an independent witness (the
  reference witness is CVS, the Evidence Sidecar; see the CVS
  repository).
- The witness preserves tamper-evident, hash-chained records of those
  events and issues receipts. It never originates traffic and never
  makes the decision it records.
- Verification of an already-issued receipt must not depend on the
  agreement layer still running, or on a subscription. A holder with
  only the record and the receipt can check both, independently.

If you already run your own ledger or audit store, it can occupy this
seam, provided it is independent of the component that makes the
decisions — a witness that shares code or control with the decider
proves nothing about the decider. What the seam requires is the
independence, not the brand.

---

## Integration checklist

1. Choose the shape: embed the library (A) or call a service (B).
2. Seed your phone book from the pins of record above, with
   provenance. Mark 1.2.0 historical.
3. If embedding: import the release whole, run its own integrity
   verifier, and confirm the computed checksum equals the pin in your
   book *in your environment* before accepting any record.
4. If calling a service: settle the seven return field names in
   writing, build the receiver to refuse unmatched field sets, and
   push launch values so the user is never re-asked for data you
   already hold.
5. Wire the witness seam: every bind, acceptance, and refusal emits
   an event; receipts are stored with the account's records and stay
   verifiable independently.
6. Test the refusal paths, not just the happy path: a record under an
   unknown pin, a return with a missing field, a terms hash that
   changed since acceptance. Each must refuse, and each refusal must
   be receipted.

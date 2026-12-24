# Integrating 512 into an existing platform

**Status:** Current. Written for a developer who already runs a
platform — an exchange, a marketplace, an agent host, a publishing
system — and wants 512 declarations and binding inside it.
It assumes you have read `README.md` (one kernel, two builds) and
`kernel-512/README.library.md` (what the kernel does and does not do).
For the step-by-step walk of one complete agreement — what happens,
in what order, and why — read `HOW-IT-WORKS.md` in this folder;
this page is the contract it walks.

State labels in this page follow the repo's honesty rule: a claim is
marked with the environment it was actually proven in. Kernel release
1.4.0 is filed in `kernel-512/` — see "Kernel pins" below
before you build against it.

---

## How this file is used — copy it; do not point at it

This file is the **record copy** of the integration contracts: the
kernel pins, the return contract, and the service wire contracts
between a platform and a declaration service. It exists so that every
enterprise integrating 512 works from the same words, settled
character for character before anything is wired.

Use it like this:

1. **Copy what you need into your own platform, and save your copy
   locally.** Your platform runs on the values it holds itself — its
   pin registry, its stored contract shapes, its configured keys —
   never on a live read of this file.
2. **Do not point at this file, and do not lock into it.** No running
   platform calls back to this repository to decide anything. If this
   file — or this repository — were destroyed or damaged tomorrow,
   nothing already running would notice: every integrated platform
   keeps its own copy, and the loss would fall on future integrators,
   not on anyone already integrated.
3. **A change here changes nothing anywhere else** until a platform's
   owner deliberately copies the newer version in — the same way a
   new kernel pin is adopted into a phone book, as a recorded act,
   never as a silent update.
4. **If your local copy and this file disagree, that is a finding.**
   Resolve it deliberately, on the record. Neither side overwrites
   the other silently.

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
| 512-kernel/1.3.2 | `188fbf4f74536221ba2b6b4207e6b96e3190187be61f52d61031de39ca7c42a7` | **Superseded by 1.3.3; legacy pair — retained for verification.** Was live in the 512 Handshake and VEX PRIME: the release that ran in `handshake/lib/kernel-512` (11 files, 116,898 bytes; its `scripts/source-integrity.mjs verify` reported OK on 27 November 2026) and was pinned by VEX PRIME from the source archive `kernel-512-source-1.3.2.zip`, SHA-256 `f3013d1eef529eafd9687e9951383b08d9568c430fe0ef08fd7a74196ae7cad5` (vex-prime `artifacts/api-server/src/vex/declaration-kernel-pin.test.ts`). Records bound under it carry this checksum — the release's build fingerprint, in the field's pre-1.3.3 sense — and remain verifiable under 1.3.3 and 1.4.1 as a named legacy pair, checked against its own worksheet (`64e9fd950c1645e968872c7f0b55a8421aa66c3daaea48793439616b8166ee02`). Not the release of record: 1.4.0 was. Its export note is not filed in this repo. |
| 512-kernel/1.3.3 | `7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5` | **Live in the 512 Handshake; the one-hash release (24 December 2026).** The release running in `handshake/lib/kernel-512` from the one-hash change. New bind records carry the one kernel hash of record — the SHA-256 of the padded canonical kernel text (`00_PROOFS/512_KERNEL_PADDED_SHA256.md`) — in `kernel_checksum`, and identity surfaces report it as the kernel pin. The release's source-byte measurement is renamed what it is, a build fingerprint (`KERNEL_BUILD_FINGERPRINT` `8ee859e7171245a0d24a0a3b61e303cb632c5e33d9f748d1384b5aa385dfb909`; 11 files, 119,761 bytes), confined to self-verification and never carried on a record, a receipt, or an identity surface. Records bound under 1.3.2 remain verifiable as a named legacy pair. VEX PRIME's pin moves to this release at the cutover (merge + republish in one sitting): version `512-kernel/1.3.3`, checksum `7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5`, from the source archive `kernel-512-source-1.3.3_1798132230912.zip`, SHA-256 `7a2b3fc3ca5cfa606ada5df0e81d69061fe8e2f7008e1879981aca2b00393591`. |
| 512-kernel/1.4.0 | `694543c560f5e6f9c8f7589159060c16ba40e64b4fa6b0d59f436373f29b76f7` | **Superseded by 1.4.1; legacy pair — retained for verification.** Was the release of record, filed in this repo (`kernel-512/`, see its `EXPORT-NOTE.md`). Records bound under it carry this checksum — the release's build fingerprint, in the field's pre-1.4.1 sense — and remain verifiable under 1.4.1 as a named legacy pair, checked against its own worksheet (`6219b02cdf0f4c09b01f6d52d0c465c0f78c507a1ce0ae599979a54741f2a171`). The vex-prime registration release: the platform profile registration ships in the kernel itself (additions-only to `profiles.ts` — eight `vex.*` fields, all DEEP, and the `vex-prime` v1.0 profile entry), because under the source-byte measurement a consumer-side registration would move the pin. Verified at filing: disk verifier (11 files, 117,909 bytes), foundation contract suite (64 assertions, entry point invoked), strict typecheck, minified production bundle at the same checksum, tamper rejection, a 9-check legacy-pair regression suite (genuine 1.2.0 / 1.3.0 / 1.3.1 pairs validate), and vex-prime registration checks — a fixture-valued record bound under `vex-prime` validates, a wrong profile checksum rejects, and the strip test (same answers minus the `vex.*` fields) validates under `512-generic`. The pre-existing profiles' checksums are byte-identical to 1.3.1's — the addition moved nothing existing. Release archive `kernel-512-source-1.4.0.zip`, SHA-256 `bd1cc46daffd6a78f7e5bd06cef62bb6a63e9e9f6f7160a11a13d5b86a08bab6`. |
| 512-kernel/1.4.1 | `7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5` | **Release of record, filed in this repo** (`kernel-512/`). The one-hash release on the archive line (24 December 2026): the same change as 1.3.3 — new records carry the one kernel hash of record (`7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5`); the build fingerprint (`KERNEL_BUILD_FINGERPRINT` `14b55acbb06c658bb4e77a2c4dac12f0425047adb8936ad0405165e43e7bf555`; 11 files, 121,785 bytes) is internal to self-verification. This kernel also admits the live line's pairs — (1.3.3, one hash) as a current cross-pair and (1.3.2, `188fbf4f74536221ba2b6b4207e6b96e3190187be61f52d61031de39ca7c42a7`) as a legacy pair, each checked against its own worksheet — so the archive of record validates what the live service has issued and issues now. One declared remainder: the two lines' profile checksums differ (their `CORE_FIELDS` differ by the `entity.legal_type` enum), so full validation of a live-line record still stops at this kernel's local profile-checksum step, and a filed record whose `entity.legal_type` is `Individual` stops at this kernel's field-value check, for the same reason. Release archive `kernel-512-source-1.4.1_1798132230912.zip`, SHA-256 `f405fa81bfbc09b748683ef7adf506f42b5f2897a4b94d451cc0b876e6c4b6c9`. |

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

## The service wire contracts (platform ↔ declaration service)

The return contract above states *what* a service returns. This
section states *how* the two sides speak — the wire contracts between
a platform and a declaration service for the signed exchange the
worked example runs: VEX PRIME (the platform) and 512-Handshake (the
service). Copy these shapes into your own implementation exactly;
field names, header names, key ids and state values are part of the
contract, character for character.

**Provenance and state of proof.** The launch, return and artefact
contracts (§2–§4) were fixed jointly for the two reference
implementations on 2026-11-08. The identity, delivery-command and
status contracts (§1, §5, §6) are recorded as built in the reference
service's code and verified from that code on 2026-11-09. Each side
has been proven in its own workspace, including refusal and sabotage
cases; a genuine cross-service run between the deployed platform and
the deployed service (production keys provisioned, a real bind, the
commanded return filed) is **NOT RUN** as of this filing, and this
section does not pretend otherwise.

### Keys — the two keypairs

*Why this exists: the two sides have never met and share no login,
no session and no trusted channel — so each proves who it is by
signing, and each checks the other's signature against a public key
it already holds. A signature can be checked by anyone and forged by
no one; that is what lets two strangers' machines trust each other's
messages without trusting the path the messages travelled.*

| Key | Key id (`kid`) | Held by | Used for |
|---|---|---|---|
| Platform launch key | `vex-prime-launch-1` | The platform (private half server-side only) | Signing the launch envelope (§2), the delivery command (§5) and the status envelope (§6). |
| Service return key | `512-handshake-return-1` | The service (private half server-side only) | Signing the return (§3). The service presents this key's public half at its identity endpoint (§1). |

Key material rules, both sides:

- Public keys are raw 32-byte Ed25519 keys, encoded **base64url
  without padding**.
- A key's **fingerprint** is the first **16 lowercase hexadecimal
  characters of the SHA-256 of the decoded 32 public-key bytes** —
  never of the encoded string.
- Private keys are generated and held **server-side inside their own
  application**. They never pass through a user interface, a settings
  form, a browser, code, or chat. The only key material that ever
  crosses a screen is a public key and its fingerprint.
- Each side learns the other's public key by configuration, never by
  trusting a value the counterparty sends mid-exchange: the platform
  fetches the service's public key from the service's identity
  endpoint (§1) and an accountable person confirms the fingerprint as
  a recorded act; the service reads the platform's origin and launch
  public key from its own server configuration.
- Production state, honestly: as of this filing the production keys
  are **not yet provisioned** in either deployed application; every
  proof above ran on workspace or ephemeral keys.

### 1. Service identity endpoint

*Why this exists: a platform should not have to take a service's word
for which key it answers for, typed into a form by hand. The service
publishes its own name card — who it is, which key it signs returns
with, and the fingerprint a person can confirm — so the platform
fetches the facts from the service itself, and the person's job is
reduced to one checkable act: does this fingerprint match?*

How a platform discovers what a service is and which return key it
answers for. Public, unauthenticated, read-only.

```
GET {service_base}/api/handshake/identity
→ 200, application/json, Cache-Control: no-store
```

All fields are present in every state:

| Field | Value |
|---|---|
| `service_display_name` | string — the service's name (reference: `"512 Handshake"`) |
| `base_url` | string \| null — the service's own public base URL, normalised (HTTPS, no trailing slash) |
| `base_url_state` | `"configured"` \| `"not_configured"` \| `"invalid"` |
| `return_key_id` | string — `"512-handshake-return-1"` |
| `key_state` | `"provisioned"` \| `"not_provisioned"` \| `"invalid"` |
| `public_key` | string \| null — the return key's public half (base64url, raw 32 bytes); null unless `key_state` is `"provisioned"` |
| `public_key_format` | `"ed25519-raw-32-base64url"` |
| `fingerprint` | string \| null — per the fingerprint rule above; null unless provisioned |
| `fingerprint_format` | `"sha256-raw-key-hex-first-16"` |
| `kernel_version` | string — e.g. `"512-kernel/1.3.1"` |
| `kernel_pin` | string — the checksum paired with that version; check it against your phone book, never adopt it from here |

A platform that fetches this endpoint records the service as
**added**. The entry advances to **confirmed** only by the
accountable person's own act on the displayed fingerprint, and to
**verified** only after a real signed exchange succeeds against the
fetched key. A `not_provisioned` or `invalid` answer is displayed as
exactly that — never as a fetched key.

### 2. Launch envelope

*Why this exists: the platform already holds the facts the service
needs, so the person is never asked for them twice — but pushed
values are only worth anything if the service can prove they came
from the platform, unaltered, for this one session. So the launch
carries a signed envelope: who sent it, which handoff it opens, and
the one address the return may be delivered to. Nothing binds
silently, and the return's destination cannot be rewritten in
transit.*

How the platform opens a declaration session at the service, with
its values pushed in. The envelope is a **compact JWS** carried as
the `launch_envelope` query parameter, alongside the existing launch
parameters.

- Protected header: `alg` `"EdDSA"`, `typ` `"VEX-LAUNCH"`, `kid`
  `"vex-prime-launch-1"`.
- Claims, exactly: `handoff_id`; `return_destination` (the absolute
  URL of the platform's return endpoint, §3); `aud` `"512-handshake"`;
  `iat`; `exp` = `iat` + **1800** seconds; `jti` (UUID).
- The service verifies signature, audience and expiry before
  accepting any completion for the handoff. A bind performed outside
  a platform launch never claims to be filed with the platform.

### 3. The signed return

*Why this exists: at the moment of agreement, both sides must end up
holding the same thing — not two copies that might differ. So the
service writes the agreement documents once, hashes them, and signs
the return; the hashes are the identity of what was agreed, and any
later copy can be checked against them. And the return is held, not
sent: delivery waits for the accountable person's own command (§5),
so nothing files itself in the moment of binding.*

When the person binds, the service generates the agreement documents
**once** — three renderings of the one binding record: the human-speed
PDF, the machine-speed JSON, and the agreement VKO for agents — hashes
and stores all three, seals the return payload, and holds it in state
`awaiting_delivery_command`. Nothing is delivered at bind. Delivery
happens only on the platform's signed command (§5). The VKO is
composed from the binding record itself, never converted from the
PDF; it carries the six receipt values under `x_512_vko.receipt`
(its `declaration_hash` is the record hash) and the issued PDF and
JSON hashes under `x_512_vko.issued_artifacts`.

The return itself is a POST to the platform's return endpoint:

```
POST {platform}/api/vex/worksheet/handoffs/{handoff_id}/return
Content-Type: application/json
X-VEX-Key-Id: 512-handshake-return-1
X-VEX-Delivery-Id: <delivery_id>
X-VEX-Signature: <base64url, no padding>
```

- The signature is **Ed25519 over the raw transmitted body bytes** —
  no canonicalisation, no JWS. `X-VEX-Delivery-Id` must equal the
  body's `delivery_id`.
- Body (protocol `"vex-handshake-return/1"`): `delivery_id` (UUID);
  `handoff_id`; `receipt` — exactly the six platform-stored values
  `declaration_hash`, `terms_hash`, `bound_at`, `worksheet_ref`,
  `kernel_checksum`, `pinned_kernel_version` (the return contract
  above states what each is read from); `artifacts` — one entry per
  document: `{kind: "pdf" | "json" | "vko", artifact_id (UUID), sha256
  (lowercase hex), bytes, content_type}`; `manifest` —
  `{handoff_id, delivery_id, pdf_sha256, pdf_bytes, json_sha256,
  json_bytes, vko_sha256, vko_bytes}`, which must equal the `artifacts`
  entries. A return sealed by the current service always carries the
  VKO entries; a return already on record from before the VKO existed
  carries only the PDF and JSON entries and remains complete as it
  stands — nothing is re-sealed. Receipt
  hashes are **not** artefact hashes; do not confuse the two sets.

### 4. Artefact retrieval

*Why this exists: the platform should never have to trust an address
it was handed inside a message — a supplied address can point
anywhere. So the return carries only opaque references, and the
platform fetches the documents from its own configured address for
the service, then checks every byte against the hashes in the signed
return before it files anything. What gets filed is what was signed
for, or nothing.*

The payload carries opaque `artifact_id`s only — never URLs. The
platform fetches the documents itself, from its own configured
service base (no redirects, no other hosts):

```
GET {service_base}/api/handshake/handoffs/{handoff_id}/artifacts/{kind}
Headers: X-VEX-Handoff-Id, X-VEX-Delivery-Id
```

The service serves its stored bytes only for its own delivery, and
only within **24 hours** of the bind. The platform verifies byte
count and SHA-256 against the manifest and durably stores every
document **before** acknowledging.

**Supplementary VKO.** A handoff already filed whose original delivery
carried only the PDF and the JSON receives its VKO at this same route:
a `vko` request against a filed handoff holding no stored VKO is
answered by supplementary delivery (response header
`X-512-Delivery: supplementary`), composed against the existing
filing. The 24-hour window governs the original delivery only and is
not applied to the supplement.

**Acknowledgement.** Only after artefact storage, guard filing and
database commit does the platform answer
`200 {status: "filed", handoff_id, delivery_id}`. An exact repeat
(same `delivery_id`, identical bytes) answers
`200 {status: "already_filed"}` and files nothing twice; a different
return never overwrites a bound handoff. Refusals:
`400` malformed · `401` signature or unknown key ·
`404` unknown handoff · `409` conflict (bound with different values,
or a `delivery_id` reused with different bytes) ·
`422` guard refusal (with reason code; nothing filed).
A handoff already bound by the paste-back fallback with identical
six values acknowledges as `already_filed`; different values → `409`.

**Retries.** The service retries only on network failure, `408`,
`429` or `5xx`, with backoff of 1 minute, 5 minutes, 15 minutes,
1 hour, then manual retry from its delivery-status surface. The
delivery window is 24 hours from the bind; a `delivery_id` issued
in-window stays valid for retries. Automatic filings are recorded
with transport `service_return`; the legacy paste-back records
(`operator_paste`) are never reinterpreted. No return, on any path,
publishes anything or takes a channel live.

### 5. The delivery command

*Why this exists: some acts should happen only when a named person
decides they happen. Filing the agreement is one of them — so the
bind and the delivery are two separate acts, and the second needs a
signed order from the platform, given when the person presses Send.
The order is small and short-lived; the documents never travel with
it. What the person pressed is what the service can prove it obeyed.*

How the accountable person releases the held return: they press
**Send final 512-Receipt** in the platform, and the platform — never
the browser carrying documents — sends the service a signed command.
The button sends a command, never the cargo.

```
POST {service_base}/api/handshake/handoffs/{handoff_id}/delivery-command
Content-Type: application/json
Origin: <platform origin>
Body: { "command_envelope": "<compact JWS>" }
```

- Protected header: `alg` `"EdDSA"`, `typ` `"VEX-DELIVERY-COMMAND"`,
  `kid` `"vex-prime-launch-1"`.
- Claims, exactly: `handoff_id`, `aud` `"512-handshake"`, `iss`
  (the platform origin), `iat`, `exp`, `jti`. Lifetime **120
  seconds**, with a **30-second** future-clock allowance.
- The HTTP `Origin` header must equal the signed `iss`, and both
  must equal the origin in the service's own configuration. No
  browser bearer authorises this endpoint.
- Success: `202` with the delivery-status object — acceptance means
  the service will now send the held return. **`202` is not a filing
  confirmation**; the platform shows **Filed** only when its own
  filing completes (§4).
- Refusals: `400` malformed · `401` bad signature, key id, type,
  origin, claims, expiry or handoff mismatch · `404` unknown handoff
  · `409` not ready, already commanded, replay — including a
  registered-but-unbound handoff, which answers `409`
  `"Handoff is not bound yet."` · `410` the bound record's 24-hour
  window has expired · `503` trust configuration missing or invalid
  · `500` unexpected.

### 6. The bind-status read

*Why this exists: the platform's Send control must light up only
when there is genuinely something to send — which means the platform
needs a way to ask, and the answer has to be one it can trust: signed
for, by the platform itself. Just as important, the answer must be
truthful about the in-between states: a handoff that hasn't bound
yet says exactly that, never a dressed-up error. Controls built on
honest states don't lie to the person using them.*

How the platform learns whether a handoff has bound, so its Send
control lights only when there is something to send.

```
GET {service_base}/api/handshake/handoffs/{handoff_id}/status
X-VEX-Status-Envelope: <compact JWS>
Origin: <platform origin>
```

- Protected header: `alg` `"EdDSA"`, `typ` `"VEX-HANDOFF-STATUS"`,
  `kid` `"vex-prime-launch-1"`. Claims, exactly: `handoff_id`,
  `aud` `"512-handshake"`, `iss`, `iat`, `exp`, `jti` (UUID); the
  timing rules are §5's. `handoff_id` must match the path; `Origin`
  and `iss` must both exactly equal the configured platform origin
  (an HTTPS origin, no path, no trailing slash); the signature is
  verified against the platform launch public key in the service's
  configuration.
- Response: `{handoff_id, state, bound, bound_at, artifacts,
  message}`. States: `launched` · `generating` · `blocked` ·
  `awaiting_delivery_command` · `pending` · `failed` · `filed` ·
  `local`.
- A registered-but-unbound handoff answers truthfully:
  `200` with `state` `"launched"`, `bound` `false`, `bound_at` null,
  `artifacts` `[]`, message `"Verified VEX launch; awaiting bind."`
  — never an expiry error.
- Refusals: `400` malformed · `401` missing or invalid envelope,
  signature, purpose, key id, claims, origin, timing or handoff ·
  `404` unknown handoff (authenticated requests only) ·
  `503` trust configuration missing or invalid · `500` unexpected.
  Refusal bodies are `{error: string}`.
- The read is select-only, answers `Cache-Control: no-store`, and is
  not subject to the 24-hour delivery window. The platform's Send
  control enables only at `awaiting_delivery_command`; a `503` is
  surfaced to the person as the keys-not-provisioned state, in plain
  words.

### 7. What is not part of this contract

*Why this exists: the fastest way to wire two systems together
wrongly is to mistake a lookalike surface for the real one. This
section names the lookalike, so nobody builds against it by
accident.*

The service also keeps a delivery-status read for its **own browser
surface** (`GET /api/handshake/deliveries/{delivery_id}`, authorised
by a browser-held capability). It is the service's internal surface,
never transmitted to the platform, and no platform may build against
it. It is named here only so nobody mistakes it for the status read
in §6.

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

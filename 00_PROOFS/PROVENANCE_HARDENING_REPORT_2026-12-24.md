# Provenance Hardening Report — 24 December 2026

**Status:** Record of the 24 December 2026 provenance episode: an outside reader's three canonicalisation findings on the public CVS core and the 512 kernel, their verification, the live-store count, and the fixes. Written the same day, under the Three-Way Mirror (§5). Every technical claim in this report points at its source — a file and line, a pull request, or a count on a PR record — and restates nothing the source does not say.

**Finder:** The three findings were found and reported by **Nikolai Nedovodin (STARGA)**, by private note to the operator on 24 December 2026. He is credited as the finder throughout. His prescription for the repair — fix the CVS core properly, refuse the field at intake in 512 — is the prescription the fixes follow.

**Home:** This report lives in the 512 repo because the episode is about the seam both halves share; the doctrine it produced (§5) binds 512 and CVS as one system.

---

## 1. The reader's note — the three findings in his words

> **1. A field the signature doesn't cover.** "If a payload has a field named `__proto__`, canonicalSerialize in core/canonical.ts drops it before hashing. So these two get the same hash: `{"action":"pay","amount":100}` and `{"action":"pay","amount":100,"__proto__":"anything"}`. Someone could add that field to a signed record, and the evidence ID and Ed25519 signature would still check out. Building the sorted copy with Object.create(null) instead of {} fixed it in my test, and the hashes of 20,000 ordinary objects stayed the same. canonicalJson in the 512 kernel does the same thing, but changing that file would probably change your kernel checksum, so there you may prefer to refuse the field at intake."

> **2. Empty fields.** "The core drops null fields, so `{"amount":100}` and `{"amount":100,"approved_by":null}` get the same hash. I know that's your rule in the CVS architecture, and that the evidence-spec profile keeps nulls and says so. But I didn't see anything in a receipt that says which rule was used. Naming it inside the signed part would help outside verifiers."

> **3. Batch size.** "merkleRoot repeats the last entry when a level is odd, so [a,b,c] and [a,b,c,c] get the same root. Nobody can slip in a different record this way, but the root alone doesn't prove how many there were. You already store leafCount, but the XRPL memo only carries the root. Adding the count to the memo would settle it."

He closed: "I only tested the public functions, not your live service, so it may already handle some of this."

## 2. The verification — each finding checked against the actual code

All three findings verified as stated, on the same day, against the code itself:

- **Finding 1 — CVS core.** `core/canonical.ts` (Evidence-Sidecar), `sortValue` builds its sorted copy into a plain `{}` (line 17). Assigning a string value to a `__proto__` key on a plain object is swallowed by the prototype setter; the field never becomes an own property and never reaches the hash.
- **Finding 1 — 512 kernel.** The same construction in the kernel's canonicaliser: `implementation/kernel-512/src/canonical.ts`, `normalizeCanonicalValue` (lines 32–44; the assignment at line 41), and in the vendored copy the handshake carries. The reader's pair was run against the kernel: both payloads produce the same hash. The `Object.create(null)` construction separates them, and ordinary payloads hash exactly as before.
- **Finding 2.** The null-drop is the declared CVS rule (CVS architecture), and the evidence-spec profile keeps nulls and says so — but a descriptor 1.0 evidence object's signed payload (`core/chain.ts`, `evidenceObjectPayload`, line 151) carries four fields and no profile member: the receipt named neither rule. Verified.
- **Finding 3.** `core/merkle.ts` duplicates the last node on odd levels (lines 15 and 35, stated in its own comment). `core/batcher.ts` stores `leafCount` (line 61); `core/settlement.ts` anchors the root alone — the XRPL memo carries `cvs/merkle-root` and nothing else. Verified.

## 3. The count — run before any merge

Before any fix merged, the live ESP store was counted, at the operator's ask, and the result was placed on Platform PR #8's record before its merge:

- **3,982 receipts** in the live store; **maximum sequence 3,982** — the run from the first receipt to the latest is unbroken.
- **Zero** receipts carry an own `__proto__` key.
- Every receipt in the store is descriptor 1.0.

The fault was real in the code. It never touched an issued receipt.

## 4. The fixes — and where each landed

**CVS — platform adoption (the live service's own core copies).** Evidence-Sidecar-Platform **PR #8, MERGED 24 December 2026, merge commit `e25c7ad7d2aafdb66dcd41b9eb2db29483cdff5d`**:
- `canonical.ts`: the sorted copy is built with `Object.create(null)`; the pre-fix serializer is retained as `canonicalSerializeLegacy`, used only to recompute stored 1.0 objects, so every 1.0 receipt keeps recomputing exactly.
- `chain.ts`: the signed payload carries `canonical_profile: "cvs-canonical-1"` if and only if `descriptor_version` is `"1.1"`; the witness path writes 1.1 and computes its ID through the same recompute function a verifier uses.
- `settlement.ts` / `batcher.ts`: the anchor transaction carries a second memo, `cvs/leaf-count`, beside the unchanged `cvs/merkle-root` memo; anchor lookup returns the count, `null` on pre-fix anchors.
- On the PR record: the new core-fixes suite passes 27/27 in both modes; the full set (22 suites × 2 modes) passes; typecheck clean. The PR's conformance return carries an eleven-item discrepancy ledger (D1–D11), including D6 and D11, carried into §6 below.

**CVS — commons (the public core).** Evidence-Sidecar **PR #11 (the three fixes) — OPEN** at the time of this report (head `5500ef26`, base `e1c7502e`), and **PR #12 (documentation) — OPEN**, merging after #11. PR #12 applies the operator's pointer rule across the CVS docs and names `core/` as the canonical source developer documentation points at. The public commons core takes the fixes on the operator's merge word; the payload construction is byte-compared across the two lanes before that word is sought.

**512 — intake refusal.** Commissioned 24 December 2026 in the 512 lane: any payload carrying a `__proto__` key, at any depth, is refused at the handshake intake before hashing, under the named refusal `HANDSHAKE_PROTO_KEY_REFUSED`; the kernel file and its checksum are not touched (the reader's own prescription for 512). **State at the time of this report: commissioned and in flight; the PR is not yet open.** This report declares that state rather than describing the fix as landed.

## 5. The doctrine the episode produced — THE THREE-WAY MIRROR

Adopted by the operator, 24 December 2026, and installed as standing doctrine the same day:

512 and CVS are ONE system. Every rule of it must agree in three places — **Written** (the document says it), **Built** (the code does it), **Deployed** (the live service runs it). Any disagreement is a named defect in a discrepancy ledger — declared, never smoothed; Nulls, Gaps & Gak applied to our own house.

Four working rules:

1. **No commission without a citation** — every builder commission names the document sections it implements.
2. **No build without a conformance return** — every builder report states what the document said, what was built, and where they differ; a silent difference is the fault.
3. **The seam is checked jointly, never alone** — hashing, canonical form, and receipts, where 512 and CVS touch, are reviewed as one act across both. This episode's first finding lived in both codebases because each was reviewed alone.
4. **The check runs on a cadence, not an incident** — the bi-weekly review is the standing mirror sweep, and it runs before every seal and every publish. Outside readers are a welcome fourth mirror, credited — as the finder is credited here.

A companion rule, adopted the same day: all documentation for developers points to the 512 or CVS canonical source where that is relevant, instead of restating the rule in its own words.

## 6. Declared remainders — unsmoothed

- **Descriptor 1.0 receipts carry the unnamed profile.** They are correct under the rule — the null-drop was always the declared behaviour — but the signed part does not name it. Descriptor 1.1 adds the naming from the next receipt forward. Nothing already issued is backfilled.
- **The anchored leaf count is not yet compared by any verifier** (Platform PR #8 ledger, D6). The count now travels onto the ledger; a verifier that checks it against the batch has not been commissioned.
- **Deployed state confirms only at republish + live check** (Platform PR #8 ledger, D11). The platform merge is in; at the time of this report the ESP republish and the live check — the first 1.1 receipt, the leaf-count memo on the next anchor — are outstanding. Until they land, the Deployed leg of the Mirror for these fixes is declared unconfirmed, not assumed.
- **Commons PRs #11 and #12 are unmerged** at the time of this report (see §4), and **the 512 intake-refusal PR is not yet open** (see §4). Both states are declared here so the report's record of the fixes is exactly as strong as the record underneath it — no stronger.

---

*Sources: the finder's note of 24 December 2026 (§1, quoted); Evidence-Sidecar `core/canonical.ts`, `core/chain.ts`, `core/merkle.ts`, `core/batcher.ts`, `core/settlement.ts` (§2); 512 `implementation/kernel-512/src/canonical.ts` (§2); the live-store count and Evidence-Sidecar-Platform PR #8, merge commit `e25c7ad` (§§3–4); Evidence-Sidecar PRs #11 and #12 (§4); the 512 intake commission of 24 December 2026 (§4).*

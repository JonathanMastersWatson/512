# The Provenance Episode — Record of Findings, Rulings, Fixes and Deployment Proof
### 512 / CVS — 24 December 2026
Status: record of the episode, kept in the archive of record (00_PROOFS/). Working outputs are in the evidence annex named below; this document is the narrative and declaration record. Under the operator's all-docs ruling of 24 Dec 2026 it converts to a VKO on the internal channel with the rest of the estate.

---

## 1. The situation

On 24 December 2026 an outside reader, **Nikolai Nedovodin, Founder & CEO at STARGA** — an adopter of 512 — read the public CVS core and privately reported three canonicalisation findings:

1. **A field the signature doesn't cover.** A `__proto__` key is dropped by the canonical serialiser before hashing, so two payloads differing only by that field hash identically, and a signature still verifies after the field is added.
2. **Empty fields.** Null-dropping makes `{"amount":100}` and `{"amount":100,"approved_by":null}` hash the same; the rule was declared in the architecture, but no receipt named which rule was used.
3. **Batch size.** The Merkle tree repeats the last entry on odd levels, so [a,b,c] and [a,b,c,c] share a root; the leaf count was stored but the anchor memo carried only the root.

The reader also supplied a runnable test: on the unfixed public code it reported 9 passed, 11 failed, every failure the `__proto__` field (the test file itself was not received; its results are recorded as reported). All three findings were verified against the code, file and line, in both codebases. The same fault lived in the 512 kernel's canonicaliser, untouched because the kernel is not re-opened lightly.

**The count.** Before any fix was merged, the live witness store was counted on the fix PR's record: **3,982 receipts, sequence 1–3,982 unbroken, every one descriptor 1.0, zero carrying an own `__proto__` key.** The fault never touched an issued receipt.

**The fourth fault was the house's own find.** The joint 512/CVS mirror review run the same morning surfaced a divergence (the archive kernel could not validate the live line's records), and checking it established a plainer fact: the handshake was stamping its receipts with the code's own build fingerprint, not with the one kernel hash of record. The one hash — `7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5`, the SHA-256 of the padded kernel text, of record in `00_PROOFS/512_KERNEL_PADDED_SHA256.md` — appeared nowhere in the running code. Self-discovery, credited as such: the outside reader found three faults; our own review found the fourth, in our own house, the same day.

## 2. The rulings

The operator's rulings, in his words where he gave them:

- **The one-hash rule.** *"The rule is simple — fix it — that 512 handshake MUST only point to the one correct hash."* Option A adopted: one hash on every receipt and kernel-identifier surface; the code's self-fingerprint renamed (KERNEL_BUILD_FINGERPRINT) and kept inside the code only.
- **Successors.** Vendored/live kernel → **512-kernel/1.3.3**; archive kernel → **512-kernel/1.4.1**, closing the archive-divergence item in the same act, with its remainder declared (§5).
- **The hash's form.** The one hash is carried in **lowercase**, the form of record in the proof file; the receipt schema accepts lowercase hex only.
- **Cutover in one sitting.** The handshake republish and PRIME's pin change land together, so no window opens where the two disagree without declaration.
- **Credit where it's due, both ways.** The outside reader is credited by name, in this record, in the hardening report, and publicly. The house's own find is credited to the house's own process, never folded into his.
- **Capture.** *"So very important we capture this entire situation and conversation and fix process and declarations and most importantly — the working examples as proof fixes were deployed and effective."* This record, the evidence annex, and the hardening report are that capture.

The episode also produced a standing doctrine, adopted the same morning: **the Three-Way Mirror** — every rule must agree in three places (Written, Built, Deployed); any disagreement is a named defect in a discrepancy ledger, declared, never smoothed; no commission without a citation; no build without a conformance return; the seam checked jointly, never alone; the check runs on a cadence, not an incident; outside readers are a welcome fourth mirror, credited. The full text is in the hardening report (`00_PROOFS/PROVENANCE_HARDENING_REPORT_2026-12-24.md`).

## 3. The fixes and where each landed

- **CVS core (the reader's three findings):** `Object.create(null)` canonicalisation with the legacy serialiser retained for 1.0 recompute; the canonical profile named inside the signed payload (`canonical_profile: "cvs-canonical-1"`, descriptor 1.1 and later); the leaf count anchored beside the root (`cvs/leaf-count` memo). Built and merged in the platform repository (Evidence-Sidecar-Platform PR #8); the same fixes carried to the public core in Evidence-Sidecar PRs #11 and #12.
- **512 intake (the kernel half of finding 1):** the kernel itself was not re-opened. The handshake's front door refuses any payload carrying a `__proto__` key at any depth, before hashing, under the refusal name HANDSHAKE_PROTO_KEY_REFUSED (512 PR #24, merged). The fault was demonstrated on the untouched code first — the reader's pair hashing identically — and a sweep proved every ordinary hash unmoved.
- **The one hash:** 512 PR #25, merged as commit `aaf3da92`. `KERNEL_IDENTITY_HASH` (lowercase, per the ruling) is stamped by the bind compile, the check receipt, the kernel-checks attestation, the gate outputs, the service identity readout, and the frontend pin; the build fingerprint is renamed and confined to the integrity self-check; pair tables rebuilt with per-release worksheet checksums; release archives filed for 1.3.3 and 1.4.1 (1.3.3 archive SHA-256 `7a2b3fc3ca5cfa606ada5df0e81d69061fe8e2f7008e1879981aca2b00393591`). Working examples — verbatim BEFORE/AFTER receipts, identity readouts, and proofs — are in the evidence annex: `00_PROOFS/ONE_HASH_FIX_EVIDENCE_2026-12-24.md`.

## 4. Deployment proof

**CVS / ESP.** The operator republished the witness on 24 Dec; the fixed code is the code serving traffic. The store then held **3,991 receipts: 3,986 old-format and 5 in the new format** (descriptor 1.1, profile named in the signed payload). The newest anchor carries both memos as designed — the Merkle root, and beside it the leaf count (`leaf-count: 1`). A new-format receipt's own verification page runs its checks and passes them. Written, Built and Deployed agree on the witness. (The ESP repository carries its own declared-errors section with this proof in its own record.)

**512 Handshake.** The cutover ran in one sitting, in this order: PRIME's pin prepared; the handshake workspace synced to `aaf3da92`; PRIME's pin landed (Verified-Exchange commit `a1f1a3b3`: 512-kernel/1.3.3, the one hash, the 1.3.3 archive; field catalogue verified 39/39 against the new kernel; PRIME republished and enforcing). The handshake republish was blocked twice and the blocks are part of this record, not smoothed over: its deployment built from a frozen copy of the app dated 26 November 2026 (regenerated from the merged code under commission, the old copy preserved), and its build then walked a nested duplicate of the tree (fixed by a deployment-configuration change in the workspace only — explicit build/run lines and a workspace scoping file; no repo file edited, the duplicate untouched). New deployment **b6bb59e9**, live 24 Dec 2026 ~19:16 UTC; the return key was retained; the old deployment served throughout, with no half-published state. Closing readouts, verbatim:

- Identity: kernel_version `"512-kernel/1.3.3"`, kernel_pin `"7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5"`.
- PRIME, on the Handshake service, after fetching identity again: **"KERNEL OF RECORD — 512-kernel/1.3.3 · read-only"** and **"CONFIRMED — ITS LAST EXCHANGE VERIFIED"**. The refusal is lifted; PRIME accepts the service under the kernel of record.

The full developer account is in the Verified-Exchange repo: `docs/KERNEL-PIN-CUTOVER-1.3.3-DEVELOPER-REPORT-2026-12-24.md` (final commit `061502c1`).

## 5. Declarations and remainders

- **The form difference (D-1 remainder).** The archive kernel verifies a live record's identity and integrity; full validation waits on the form difference, declared here. On the genuine filed record of November 2026 the difference surfaces at the field-value check: its entity type is a value the archive's form no longer carries; its pair and worksheet are admitted and its record hash verifies. Closing it means changing the forms — the operator's design call, not made in this act.
- **The witness identity (CVS-5).** The witness is live and its operator of record is undeclared. The operator ruled: **the ESP owner cannot be the same as VEX** — the witness must be independent of the platform it witnesses for; VEX holds an account within ESP, it does not own it. The identity is set when ESP has its own operator (ESP Inc., to incorporate); until then the gap stands declared, here and in the seal record. One act in this episode is recorded because the doctrine requires it: an instruction to name Verified Exchange Inc. was given, and withdrawn by the operator on the independence ground before it took effect; settings saved under it existed for under five minutes, were never deployed, never reached a receipt, and were removed and verified the same morning.
- **The nested duplicate tree** still stands in this repo, disarmed by the deployment configuration; its removal is a repo change needing its own word.
- **The deployment configuration lives in the workspace** (build/run lines and the scoping file), not in this repo; a workspace reset from the repo would need both re-applied before a publish.
- **Old receipts** keep the rule they were issued under: descriptor 1.0 records name no canonical profile, and are recomputed by the retained legacy serialiser. Nothing was backfilled.
- **Post-quantum signatures** (the reader's separate note: dual ML-DSA-87 + SLH-DSA-SHAKE-256s verification) are logged as a post-seal design item for the CVS canon. No pre-seal change was made.

## 6. What the episode is

A stranger read the public code, found it wanting in three places, and said so privately. The house verified every word, counted what the faults had touched — nothing — fixed them in the open, and in the same review found a fourth fault of its own, larger than the three, and fixed that too, on the record, the same day. That is the provenance argument, demonstrated on the house itself: the record can prove what happened, because the record was kept as it happened — findings, rulings, fixes, blocks, and remainders alike, none of it smoothed.

*Record assembled 24 December 2026 from the day's verified readbacks: the fix PRs and their conformance returns, the evidence annex, the ESP lane's deployment verification, and the BUILD OUT lane's cutover report. Sources are named at each claim; where a fact rests on another lane's verified report, it says so.*

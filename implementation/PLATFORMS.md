# The two 512 platform builds

Both builds are applications over the **one** kernel library in
`kernel-512/`. Neither contains kernel code of its own; each imports a
pinned kernel release whole. This page is the map a new developer
needs: what each build is for, what it does, and the exact state of
its source export.

---

## 1. 512 Governance Platform — the full desk

**Folder:** `governance-kernel/`
**Reference build:** Replit project "512 Executable Governance Kernel".

The complete declaration surface:

- The seven question panels (I accountability, II participation,
  III exit, IV terms, V change notice, VI human escalation,
  VII binding), every canonical field on the table.
- Three honest field states everywhere: answered / explicitly
  declined / unanswered. Unanswered is draft-only; a declaration
  binds when every field is closed and its terms reference is
  coherent — satisfaction (green checks) is shown, never required,
  because requiring it would coerce the declarant.
- Domain profiles and word packs supply wording mapped onto the
  canonical spine. They cannot reorder, rename the meaning of, or
  replace a core question.
- The explicit bind action compiles the declaration into the
  canonical hashed `BindRecord` and only then enables the Commit
  Gate.
- Sell-side and buy-side surfaces in one application, with the
  handshake depth shown against each declaration.

**Export state:** the foundation contract tests and their test-support
files are exported (`governance-kernel/tests/`, `governance-kernel/src/`)
and pass against the kernel of record. The full application source
export is a pending milestone; until it lands, this folder's README
describes the expected layout, and the tests are the runnable truth.

**Known fault, recorded honestly:** this build's deployed copy has
shown "evaluator unavailable" since its first deployment — the
1.2.0 kernel's integrity measurement read runtime function-source
text, which changes shape between environments, so a faithful copy
can fail its own check in a production bundle. The diagnosis and the
fix (measure source-file bytes instead) are recorded in
`kernel-512/EXPORT-NOTE.md`; the fix ships as kernel release 1.3.0.
A legacy-record defect found on 1.3.0's first import — records bound
under 1.2.0 had their checksums accepted but their version strings
rejected, blocking validation and growth — is corrected in release
1.3.1, which accepts records by exact (version, checksum) release
pair; see its export note. (Release 1.4.0, filed 2026-11-07, adds the
vex-prime profile registration; this build's own re-import is a
separate step, reported where it lands.)

---

## 2. 512-Handshake — the basic service

**Folder:** `handshake/`
**Reference build:** Replit project "512-Handshake", live at
512-handshake.replit.app.

The same declaration through the smallest honest door:

- Seven panels, but only the **core answers** on the table — ten
  fields carry a complete basic declaration. Every other canonical
  field exists one tap away in a per-panel "+ Add detail" drawer,
  so nothing is cut; it is shelved, labelled, and reachable.
- Panel VII has no drawer, by design: there is no eighth question.
- Terms lead with generation: a one-page terms document produced
  from the declarant's own answers, fingerprinted, which the
  declarant hosts anywhere public. Bringing an existing document
  is the second door.
- Review is a plain-language **read-back** — your answers as
  sentences — plus the list of what you did not state. Declining
  that list is one explicit act at review, recorded field by field;
  the bound record is always the full canonical shape the kernel
  requires.
- Depth is labelled on the declaration itself: a core-only
  declaration reads "HANDSHAKE"; added fields read "CORE + N".
- A bound declaration can be downloaded as an agreement PDF
  carrying the record hash and the terms fingerprint, so both
  parties hold the same copy. The PDF is a rendering of the record,
  never an input to it.
- Declarations can be launched by a connected platform (today:
  VEX PRIME), which pushes an extra, clearly-labelled layer of
  platform fields into the add-detail drawers. Field definitions
  become part of the service only through a versioned kernel
  profile registration — platforms push *values* at launch, never
  definitions at runtime.

**Export state:** source export pending — owed before the
December 5 seal. The deployed service imported kernel 1.3.1 on
2026-11-05, was published, and passed full deployed acceptance the
same day (integrity at the 1.3.1 pin, walkthrough, terms round
trip, bind-grow-bind, persistence). Kernel 1.4.0's import is the
next step; until it lands, the deployed service runs 1.3.1, and
this page does not pretend otherwise.

---

## What the two builds prove together

The kernel is the law; the surfaces are interchangeable. A
declaration bound in the basic service is the same canonical record
the full platform compiles — same fields, same hashes, same gate.
A developer building a third surface needs the kernel, the tests,
and this page: pick the depth your users can carry, and let the
kernel hold the line underneath both.

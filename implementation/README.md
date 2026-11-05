# 512 Reference Implementation

**Status:** Active — the kernel library is exported and verified; the two
platform builds are documented in `PLATFORMS.md` and their application
sources land here as milestone exports (see each folder's README for its
exact state).

---

## One kernel

There is **one** 512 kernel. Everything in this folder either *is* that
kernel or *calls* it — nothing re-implements it.

- `kernel-512/` is the kernel: a pure TypeScript library (no I/O, no
  network). It holds the seven canonical invariants, the seven-question
  spine, the checks, binding and record compilation, canonical hashing,
  the Commit Gate evaluator, and the obligation fold.
- Version numbers (1.2.0, 1.3.0, …) are **releases of the one kernel**,
  not separate kernels. Each release is pinned by the checksum its own
  integrity check computes; consumers import a release whole and never
  adjust the pin to match their environment.
- Both platform builds below import the same library. If two copies of
  the kernel ever disagree, that is a defect to report, not a variant
  to maintain.

## The two platform builds

Two working applications sit on the kernel. They differ in how much of
the declaration surface they put in front of the user, not in the law
they enforce — the kernel underneath is identical.

| Build | What it is | Folder |
|---|---|---|
| **512 Governance Platform** | The full desk: the complete seven-question worksheet, every field, domain profiles and word packs, the binding flow and the Commit Gate UI. | `governance-kernel/` |
| **512-Handshake** | The basic service: the seven panels with only the core answers on the table, every other field one tap away in an add-detail drawer, a plain-language read-back, and an explicit bind. Built to be the smallest honest door into a 512 declaration. | `handshake/` |

See `PLATFORMS.md` for what each build does, what state its export is
in, and how it consumes the kernel.

## Building with it

1. Start from the kernel, not an app: read `kernel-512/README.md`, then
   run the foundation contract tests in `governance-kernel/tests/`
   against it. The tests are the fastest honest introduction to what
   the kernel guarantees.
2. Verify before you trust: `kernel-512/EXPORT-NOTE.md` records the
   provenance and per-file SHA-256 of the exported library, and how its
   integrity measurement behaves. A copy that does not match those
   hashes is not this kernel.
3. Build your own surface the way the two builds do: your application
   collects declarations and calls the library. It never edits the
   library to fit — if the kernel seems to need changing for your use
   case, open that as a kernel question, not a local patch.

**Already run a platform?** Read `INTEGRATING.md`: the integration
framework (kernel, contract, example, your adapter, witness), the
two integration shapes, the kernel pin registry, the seven-field
return contract, and the worked example — 512-Handshake.

## What this is not

- Not the specification. The normative specification is `512-core/`
  (canonical kernel, canon, genesis records). Where code and spec
  disagree, the spec governs.
- Not the frozen minimal gate. `runtime/` holds the earlier Python
  reference gate under `INTERFACE_LOCK.md` — its interface is frozen
  and it is left untouched.

## How this folder stays honest

This repository is the **archive of record, not a workbench**. Code
arrives as milestone exports from the reference builds, each verified
file-by-file against its source before it lands, and each folder's
README states plainly what is present, what is pending, and what has
actually been proven — in which environment. A build that has only run
in a development preview is labelled as such; nothing here claims a
deployed result it has not produced.

## License

The repository's `LICENSE` (CC BY 4.0) covers written documentation
only. All code in this folder is released under the **Apache License
2.0**. See `LICENSE-APACHE.md`.

## Sealing

This folder is included in the repository's sealed archive state. The
December 5, 2026 final seal covers whatever implementation code is
present at that date. See `LIVING_DOCUMENTS.md`.

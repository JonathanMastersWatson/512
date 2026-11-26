# Definitions

This document defines terms as they are used in the 512 Kernel.

These definitions clarify language.
They do not add rules, permissions, or enforcement mechanisms.

If a definition conflicts with the kernel text, the kernel prevails.

---

## Agent

Any software system, automated process, organization, or individual
capable of initiating or responding to an interaction.

---

## Human

A natural person.

---

## Interaction

Any exchange, action, transaction, or influence between agents,
humans, or systems that affects rights, data, resources, or outcomes.

---

## Consent

A clear, affirmative agreement to participate in an interaction.

Consent must be:
- explicit, and
- attributable to the consenting party.

Consent may be withdrawn.

---

## Exit

The ability of a party to discontinue participation in an interaction
without coercion or undisclosed penalty.

---

## Force

Any action that compels behavior through physical, technical,
economic, or systemic coercion without consent.

---

## Fraud

Any action that induces participation through deception,
misrepresentation, or omission of material facts.

---

## Contract

An explicit agreement governing an interaction between parties.

A contract may be human-readable, machine-readable, or both.

---

## Rule

Any condition, constraint, or logic that governs or limits interaction.

---

## Hidden Rule

A rule that materially affects interaction but is not disclosed to
affected parties in advance.

---

## Fail Open

Gate fail-open: the I6 constitutional principle governing gate behaviour
when evaluation cannot complete. Witness fail-open — witnessing never
blocks execution — is a different property in a different layer.

When a running gate cannot complete evaluation — due to timeout, a missing
input, a failed self-check, or any condition preventing evaluation from
completing — the gate returns an honest-null DENY naming the check that
could not complete. The action is held back. The reason is named. The DENY
is receipted. Retry is explicitly permitted once the cause is resolved.

When the gate is not running — crash, network partition, or no answer
reaching the caller — it issues nothing. No ALLOW exists, so nothing
commits; the commit path records the hold with its cause named, never as a
gate DENY. The CVS sidecar records that period as a gap.

Fail Open does not mean execution continues without admissibility being
established. It means the system must not weaponise its own failure as
concealed restriction — the DENY reason is disclosed, the commit boundary
holds, and the human party retains the ability to retry.

The authoritative elaboration is
`512-core/KERNEL/I6_CONSTITUTIONAL_ELABORATION.md §7`.

Fail Open governs evaluation that cannot complete only. It does not govern what a
system must do when the gate evaluates and produces DENY due to constraint
violation. Those obligations — disclosure of the violated invariant and
return of authority to the human party — are defined in the kernel clauses
"reveal governing rules" and "default to human choice."

---

## Kernel

The canonical text contained in `512-kernel.txt`.

The kernel is immutable.

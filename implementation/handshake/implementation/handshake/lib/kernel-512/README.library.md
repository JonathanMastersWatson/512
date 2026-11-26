# 512 Kernel

> 512 is a voluntary system for making commitments inspectable. You write down
> the rules you operate by: who is accountable, who may take part, what terms
> apply, how people leave, how changes are announced, and who answers when
> something breaks. A gate can evaluate a proposed action against a declaration
> and the live inputs supplied to it. A separate witness can preserve
> tamper-evident event records. Participation remains voluntary.

This folder contains the **512 kernel library**. It is the rules-and-records
engine used by the Governance Kernel worksheet. It is not, by itself, a running
HTTP server or a complete production platform.

## Start with one distinction

**512 binds declarations, not facts.** A check can confirm that a declaration
contains the required information and that a proposed action matches the
declared rules. It cannot, by itself, prove that an email address works, that
notice was read, that a person was free from coercion, or that a statement is
true in the outside world.

A satisfied check means the specified safeguard is recorded or the supplied
inputs pass that check. It is not a general truth certificate. Where a check
needs evidence that is not available, the result should remain unmet or
unavailable rather than being guessed.

## What the kernel does

The library provides:

- A canonical seven-rule constitution and a versioned worksheet schema.
- Typed declaration fields, including distinct states for a declared value,
  an explicit null/decline, and an unanswered field.
- Profile schemas that add fields without changing the canonical question
  sequence.
- Canonical JSON serialization, SHA-256 hashing, and integrity checks.
- A compiler that validates a completed declaration and produces a local,
  versioned bind record.
- Draft checks and a commit-gate evaluator. The live gate accepts a bound
  record, an action proposal, and live inputs supplied by its caller; it returns
  `ALLOW` or `DENY` with named check results.

The gate does **not** carry out the proposed action or create a charge. Its
decision receipt records `action_executed: false` and `charge_created: false`.
A denial means that this platform gate did not authorize that proposed action;
it is not a punishment, legal judgment, or restraint on what someone may do
elsewhere.

## The seven questions

The worksheet records:

1. **Accountability and authority:** Who is responsible, and on what basis?
2. **Participation:** Who may take part, and under what stated conditions?
3. **Exit:** How can each party withdraw, and what stops or remains?
4. **Terms:** Which version applies, and are terms equal for all parties?
5. **Change notice:** How are affected parties told when rules change?
6. **Human escalation:** Who can be contacted when a check cannot be completed?
7. **Binding:** Which declaration is being made immutable and versioned?

The exact canonical statements and field identifiers live in
[`src/schema.ts`](./src/schema.ts). Treat those strings and identifiers as
versioned protocol data, not copy that can be casually paraphrased.

## How a decision is made

1. A person chooses whether to make a declaration and fills in the worksheet.
   They may leave a field unanswered or explicitly decline to provide it.
2. Draft checks inspect the in-memory answers and return a status, summary, and
   reasons. They do not bind the answers.
3. Binding is a separate, explicit operation. The compiler validates the
   active fields, builds a canonical record, and calculates its hash. It does
   not write that record to CVS.
4. A caller may pass a bound record, a structured action proposal, and current
   live inputs to the commit gate. The gate evaluates the supplied inputs; it
   does not fetch them or execute the action.
5. A separate witness can record and chain events. That witness is not the
   policy engine and must not be treated as if it made the decision.

The design is for machines to apply declared conditions literally and
consistently, while questions of fairness, arbitration, and judgment remain
with people. The kernel is not a court, identity-verification provider, or
general-purpose fact checker.

## What is connected in this workspace

`@workspace/kernel-512` is a TypeScript library, not an HTTP service. The
[`Governance Kernel worksheet`](../../artifacts/governance-kernel/) imports it
directly for local draft checks and examples. The workspace also contains an
API Server artifact, but this package does not define its own REST routes.

CVS is an independent witness, not part of the kernel. The CVS Capture Plane
transport is not configured from this package, so a local gate result or
training replay is **not** a CVS receipt and should not be described as
externally witnessed. Do not add a local CVS fallback, receipt minting, or
network writes to this library.

## Source map

| File                                     | Responsibility                                                  |
| ---------------------------------------- | --------------------------------------------------------------- |
| [`schema.ts`](./src/schema.ts)           | Canonical invariants, questions, fields, and fixed attestations |
| [`profiles.ts`](./src/profiles.ts)       | Versioned profile extensions and their checksums                |
| [`canonical.ts`](./src/canonical.ts)     | Stable JSON serialization, SHA-256, and source normalization    |
| [`bind.ts`](./src/bind.ts)               | Declaration validation and local bind-record compilation        |
| [`record-hash.ts`](./src/record-hash.ts) | Bind-record hash calculation and verification                   |
| [`commit-gate.ts`](./src/commit-gate.ts) | Draft constraints, action checks, and `ALLOW`/`DENY` decisions  |
| [`checks.ts`](./src/checks.ts)           | Kernel integrity manifest and verification                      |
| [`worksheet.ts`](./src/worksheet.ts)     | Worksheet checksum and versioned manifest helpers               |
| [`types.ts`](./src/types.ts)             | Declaration, record, event, and verification contracts          |

## Verify a change

Run these commands from the workspace root:

```sh
pnpm run typecheck:libs
pnpm --filter @workspace/governance-kernel run typecheck
pnpm --filter @workspace/governance-kernel run test:foundation
pnpm --filter @workspace/governance-kernel run test:regression
```

Changes to canonical rules, schemas, serializers, or check logic can change
kernel or worksheet checksums. Keep the versioned definitions and their
integrity checks in sync, and never weaken a result just to make a sample
declaration appear complete.

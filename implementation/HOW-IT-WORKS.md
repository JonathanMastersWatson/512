# How it works — a 512 agreement, step by step

**For the developer or CTO evaluating an integration.** This page
walks one complete agreement — a platform sending a person to a
declaration service, the person binding, and the record coming home —
in the order it happens, with the mechanics a technical reader needs
to judge the design. It is the companion to `INTEGRATING.md`, which
carries the contracts themselves (pins, field names, wire formats).
Where the two disagree, `INTEGRATING.md` governs.

One boundary, stated up front: this page explains everything that
happens *between* the systems and everything a counterparty can
check. It does not describe how the declaration kernel evaluates a
record internally, and it does not describe how a platform turns its
own material into the objects it publishes. Those are the two
engines, and they stay closed — the same way you can fully verify
what a notary did without being shown how the notary runs their
office. Trust here comes from checking outputs against inputs, never
from seeing inside the machinery.

---

## The cast

- **The platform** — the system the person already has an account
  with (the reference platform is VEX PRIME, a publishing exchange).
  It holds the person's identity and standing facts, owns the
  relationship, and keeps the filed record.
- **The declaration service** — a small, separate service that
  carries the declaration itself: the questions, the read-back, the
  bind (the reference service is 512-Handshake). It is deliberately
  thin: it owns no accounts and no relationship with the person
  beyond the session it was handed.
- **The kernel** — a pinned library inside the service that compiles
  the person's answers into one canonical record and evaluates it
  against fixed rules. The platform never imports the kernel; it
  holds the kernel's *pin* — a (version, checksum) pair — and checks
  records against it.
- **The witness** — an independent record layer (reference: CVS)
  that receives events from the agreement layer and issues receipts.
  It never makes the decisions it records.
- **The person** — the accountable human. Not a bystander: two of
  the steps below are theirs alone, and the design is honest about
  which and why.

## Before anything: each side learns the other's key

There is no shared login between a platform and a service, and no
session they both sit inside. They trust each other the way
strangers with good paperwork do: by signature.

1. Each side holds an Ed25519 keypair, generated and kept
   server-side inside its own application. The private half never
   crosses a screen — not a settings form, not a browser, not a
   chat. What crosses screens is public keys and fingerprints.
2. The platform operator adds the service by its link. The platform
   fetches the service's public identity — its name, its return-key
   id and public key, and a fingerprint (a short digest of the key
   a human can compare) — from the service's own identity endpoint.
3. The operator confirms the fingerprint. That confirmation is a
   recorded human act, and the service's entry is labelled in three
   earned states: **Added** (fetched), **Confirmed** (a person
   checked the fingerprint), **Verified** (a real signed exchange
   has succeeded against that key). Nothing displays Verified on the
   strength of setup alone.
4. The service, symmetrically, is configured with the platform's
   origin and launch public key in its own server configuration.
   Each side's trust comes from its own configuration — never from a
   value the counterparty supplies mid-exchange.

## Step 1 — The platform launches the session

The person is working in the platform and opens the agreement. The
platform builds a **launch envelope**: a compact signed token
(JWS, EdDSA) naming the handoff, the platform's return address, the
intended audience, and a thirty-minute expiry, signed with the
platform's launch key. The values the platform already holds about
the person and their account travel as launch values alongside it.

The service verifies the signature, the audience and the expiry
before it accepts anything about the session. A session that arrives
without a valid envelope is just a standalone visit — it may still
bind, but it can never claim to be filed with the platform.

What the person experiences: the declaration opens already carrying
their facts. They review and correct; they are never re-asked for
something the platform already knew. Prefill is a convenience, never
a consent — nothing in the envelope agrees to anything on anyone's
behalf.

## Step 2 — The person declares

The declaration is seven questions — who is accountable, what is
being offered, under what standard, on what service terms; the full
set with its field definitions lives in `INTEGRATING.md` and the
kernel's profile registration. The service presents the questions,
the person answers, and every answer is shown back in plain language
before the bind.

One interface rule is load-bearing, and it is the deny-by-default
principle wearing a form: **every line item starts at Decline.**
Agreement exists only where the person personally clicked Agree, per
item. There is no pre-ticked box, no global "agree to all," no
default that binds silently — because at machine speed the pace of
the interaction is itself the evidence that a human, and not a
script, made the decision.

## Step 3 — The bind: one record, two speeds

When the person binds, three things happen inside the service, in
this order:

1. The kernel compiles the answers into **one canonical record** —
   a single object whose identity is its hash — and evaluates it
   against its fixed checks. The record either binds or it does not;
   a refusal is produced the same way, with the reasons named, and
   is receipted exactly like a success.
2. The record is rendered at **two speeds from the same source**: a
   human-speed agreement (the PDF a person reads and keeps) and a
   machine-speed agreement (the JSON a system files and checks).
   Neither is a translation of the other; both are printings of the
   one record, which is why the two can never drift apart.
3. The service computes the **512-Receipt**: the small fixed set of
   values read off the bound record — the declaration hash, the
   terms hash, the bind time, the record reference, and the kernel
   (version, checksum) pair it was bound under. These six values are
   what the platform will file. The documents are hashed, stored,
   and the whole return is **held**. Nothing is sent anywhere yet.

## Step 4 — The platform asks: has it bound?

The platform's Send control must not light up on a guess, so the
platform polls a **bind-status read**: a short-lived signed envelope
of its own (a different type from the launch envelope, same key)
asking the service for one handoff's state.

The service answers from its own records, in one of eight named
states — launched, generating, blocked, awaiting delivery command,
pending, failed, filed, local. The answer for a handoff that has not
bound yet is plain and truthful: still launched, not bound, awaiting
the bind. The platform enables its Send control only at the one
state that means "documents ready and held."

## Step 5 — The person sends

Filing is a separate act from binding, and it belongs to the person.
When they press **Send final 512-Receipt**, the platform builds a
third signed envelope — a **delivery command** — and posts it to the
service. The command is small, names the handoff, and lives for two
minutes. It carries no documents; the button sends an order, never
the cargo.

The service checks the command's signature and origin against its
configuration and answers **202 — accepted**. That number is
carefully not a success claim: it means "order received, delivery
now runs." A command that arrives before the bind gets a truthful
409 — "not bound yet" — and a command for a handoff whose 24-hour
delivery window has closed gets a 410.

## Step 6 — The return, and the platform files

On the accepted command, the service sends the held return to the
address inside the original launch envelope:

1. The return POST carries the 512-Receipt's six values, references
   to the two agreement documents with their hashes and byte counts,
   and a signature over the raw body bytes made with the service's
   return key.
2. The platform verifies the signature against the return key it
   fetched and confirmed in setup — a return signed by any other key
   is refused, however well-formed.
3. The platform then fetches the two documents **itself**, from its
   own configured address for the service, using the opaque
   references — never an address supplied inside the message — and
   verifies each document's bytes against the signed hashes.
4. Only when the documents are stored and match does the platform
   file the receipt, mark the handoff **Filed**, and answer the
   service's delivery as complete. An exact repeat of the same
   delivery is acknowledged as already filed and changes nothing; a
   conflicting return for the same handoff is refused.

If the delivery fails in transit, the service retries on a fixed
backoff inside the 24-hour window; the record of every attempt is
kept as filing evidence.

## Step 7 — Executions, and the witness

The filed agreement is what later activity runs *against*: when the
platform's channel serves a fetch, the fetch executes under the
bound declaration, and the terms of that execution — price, split,
parties — are recorded against the agreement's hashes.

Those executions are what the witness sees. The platform opens a
listening path to the witness; the witness records the activity in
its own hash-chained receipt stream and issues **CVS receipts** —
proof that an independent party saw the activity happen. Two
receipts therefore exist in this system and are never confused: the
**512-Receipt** proves an agreement was processed and what it
contained; a **CVS receipt** proves witnessed activity under it. If
no witness is connected, the platform says so plainly — the channel
runs declared **UNWITNESSED** — and never presents its own emissions
as receipts.

## What a CTO should check us on

- **The pin, not the promise.** Any record's kernel (version,
  checksum) pair can be looked up in the phone book in
  `INTEGRATING.md`. A pair that isn't there, or doesn't match, is a
  refusal — in your integration too, not just ours.
- **The issuer is never the checker.** The service that issues the
  512-Receipt does not decide whether the platform files it; the
  platform's guard verifies signature, pin and document hashes
  independently. Either side can be replaced without the other's
  permission.
- **Exit cannot be declared away.** A declarant can narrow many
  things, but the record's exit terms survive every configuration —
  a declaration that tries to remove them does not bind.
- **Enforcement is detectability.** This system does not claim to
  make a false declaration impossible. It makes a false declaration
  *permanent, attributable and checkable* — the lie is fixed in
  place, signed, and witnessed, which is the property enforcement
  actually runs on.
- **Failure is a state, not a silence.** Every refusal in the flow —
  bad signature, wrong pin, conflicting return, unbound handoff,
  expired window — has a named answer, and refusals are receipted
  like successes. An integration that only tests the happy path has
  tested the least important half.

## State of proof, honestly

The contracts are proven on each side in its own workspace,
including the refusal and sabotage cases. As of this writing, the
production keys are not yet provisioned in the deployed
applications, and the first genuine end-to-end run — real bind,
the person's Send, the return filed in the platform — has not yet
been executed between the deployed services. This page describes
the design as built and workspace-verified; it does not claim a
production crossing that has not happened.

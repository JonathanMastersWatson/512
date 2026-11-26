# The agreement: seven questions, two speeds

**Document:** `512-the-agreement` · **Status:** Explanatory. Not part of the
canonical kernel. For the philosophy, read `READ_THIS_FIRST.md`. This page is
the mechanics: what a 512 agreement actually is, in human terms.

---

## A 512 agreement is the answers to seven questions

That's all it is. No new legal species, no exotic instrument. A person or a
company sits down and answers, about their own offer:

1. **Who stands behind this** — and is anyone being forced, or lied to?
2. **Did everyone say yes** — explicitly, voluntarily, on purpose?
3. **Can anyone walk away?** Exit has to actually work.
4. **What are the terms** — written down, and the same for everyone?
5. **Is anything hidden?** No rules that aren't in the document.
6. **When something breaks, does the gate fail open** — named, revealed, and
   handed to a human?
7. **Is it sealed?** Bound and hashed, so it cannot quietly change later.

The system checks that the answers are *complete and consistent*. It does
not check that they are *true* — nobody can check that, and 512 doesn't
pretend to. Green means **declared**, never "true."

When the answers are complete, they are bound together with the terms into
one record, and the record is hashed. **That record is the agreement.**
Answer differently later and you don't edit it — you make a new version,
and the chain shows both.

## The hash: a fingerprint for a document

One tool runs through everything here: the **SHA-256 hash**. It is a
fingerprint computed from the exact contents of a record. Feed in the same
contents and you get the same fingerprint — every time, on any machine,
anywhere. Change one character, one comma, and the fingerprint comes out
completely different. And it only works one way: from the fingerprint,
nobody can rebuild the document.

512 uses the hash three ways:

- **To seal.** When the answers and terms are bound, their hash is taken.
  That hash *is* the identity of that version of the agreement. Change
  anything afterwards and the hash won't match — the change is visible to
  anyone who checks.
- **To point.** Instead of "the terms from some time in March," you name
  the hash. It identifies one exact version, and no other.
- **To check.** Anyone holding the agreement can recompute the hash in
  seconds and confirm they hold the real thing — no account, no
  permission, no asking the platform.

You never compute one by hand; software does it instantly. But you will
see them — 64 characters of letters and numbers — printed on the PDF and
carried in the JSON. That's the fingerprint, on the agreement itself.

## One agreement, two speeds

The same bound record comes out in two forms:

- **Human speed — a PDF.** Read it, print it, file it. It is a regular
  agreement document with the questions, the answers, the terms, and the
  hashes on it. You store it wherever you store agreements. It stays
  readable forever, no software required.
- **Machine speed — a JSON.** The same agreement as data, so software can
  check it in microseconds: are the answers complete, is this the version
  that was agreed, has anything changed since the hash was taken.

Neither is a copy or a summary of the other. Both render from the one bound
record — so the document a human reads and the object a machine checks can
never drift apart.

## You already know how this works: it's the checkbox

A seller sets up their 512 once: their seven answers, their terms. That's
the standing offer.

A buyer meets it the way they meet any terms — **they agree to it**, the
way you'd tick "I agree to the terms and conditions." One difference
matters:

A normal checkbox leaves the only copy with the company. The terms can
change next month, and you cannot prove what you agreed to. With 512, the
tick binds the buyer to *that exact version* — the answers and terms as
they stood at that moment, identified by their hash — and **both sides
hold the same artifact**. The seller cannot quietly rewrite it. The buyer
cannot claim they agreed to something else. The agreement either side
produces, years later, is checkable against the hash in seconds.

## And someone witnesses it

When two or more parties agree — one side's declaration, the other side's
yes — the moment doesn't just vanish into two private inboxes. It is
**witnessed**. A separate component, the witness (CVS, the Evidence
Sidecar), records what happened: who declared, which exact version was
agreed to, when, and what the gate answered. Each record is hashed and
chained to the one before it, so the history can't be quietly rewritten,
and the chain is anchored to a public ledger (XRPL), outside any one
party's control.

That is why the proof effectively lives forever. Both parties hold their
own copies of the agreement and its receipt, and the anchored fingerprint
means a copy produced ten years from now can still be proven genuine —
even if the platform that ran the exchange no longer exists. The witness
never judges the deal and never enforces it. It just makes sure that what
happened can never be un-happened.

## What it doesn't do

It doesn't make anyone honest. A liar can answer all seven questions with
lies, and the record will bind beautifully. What 512 does is fix the lie in
place: attributed to an accountable party, timestamped, unchangeable,
producible as evidence. Ordinary agreements work the same way — a signed
contract can be full of lies too. The signature was never proof of truth.
It is proof of *who promised what* — and that proof is what 512 makes
cheap, instant, and available to machines as well as people.

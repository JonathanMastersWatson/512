# Agreement template 0.3 — pending review

## Authority and activation

The document of record is the operator's uploaded
`AGREEMENT-TEMPLATE-SPEC-2026-11-16_1794841839735.md` (SHA-256
`08fcaa3f4d9c8f84922ca1d711107f87673e7191a2cf14e2eff64182ed866e8c`),
with the operator's explicit missing-name fallback and unavailable-witnessed-branch
rulings. The PDF candidate uses the file's middle-dot identifier separators and
metric/identifier punctuation.

The registry records **0.3 — PENDING REVIEW**, reviewer/date/outcome all null.
**incumbent — OF RECORD** is retained without claiming a historical lawyer's
review. Both bind entry points use the registry gate and delegate to the
unchanged incumbent document generator. There is no endpoint to approve or
promote a template. Promotion requires an explicit recorded review PASS
(reviewer, date, outcome) and an authorized versioned selection change; changing
a registry label alone cannot activate candidate rendering.

The candidate is accessible to offline test/demo renders, not new binds. No
existing document, record, hash, delivery payload or production row is replaced.
The JSON renderer and Schema PRIME file are untouched.

## Inputs and limits stated explicitly

The kernel record does **not** contain `consent_text`, `consented_by`,
`channel_name` or `account_name`. The signed launch's preserved consent evidence
and identity claims are therefore an explicit immutable render context. Headless
binds now preserve that context alongside their snapshot, outside the kernel
record. Consent text is retained from the original verified claim, without the
input validator's presence-check trimming. Absent names use the operator's
artifact-name/accountable-party fallbacks; each render returns a separate
fallback report.

Identical **full render input** (record + exact terms + preserved consent +
identity/witnessing context), template version, pinned fonts and locked renderer
dependencies produces identical PDF bytes. The literal assertion that the
kernel record *alone* determines independent account/channel names and consent
wording is not implementable without changing that record or omitting those
slots. This remains a specification qualification, not an unevidenced promise.
The determinism tests exercise the full input; an additional test demonstrates
that different context with the same kernel record changes the document.

A witnessed or unknown witnessing state refuses with
`AGREEMENT_WITNESSED_TEMPLATE_UNAVAILABLE`; it never falls through to unwitnessed.
Missing consent refuses with `AGREEMENT_CONSENT_EVIDENCE_MISSING`; a consent date
that disagrees with the record refuses with `AGREEMENT_CONSENT_EVIDENCE_MISMATCH`.
There is no invented browser consent-text/by fallback.

Two valid kernel identifier cases lack literal rendering instructions:
* A `verifiable` identifier can lack an evidence reference under current intake
  rules. Rendering `checkable at {evidence_ref}` then refuses with
  `AGREEMENT_INPUT_MISSING` naming that reference rather than inventing one.
* Sensitive valued identifiers may be stored as `verified_without_retention`,
  with no identifier value. The candidate refuses with
  `AGREEMENT_IDENTIFIER_VALUE_NOT_RETAINED` rather than reconstructing a private
  value from launch evidence or presenting it as declined.

These cases must be resolved before the candidate can replace the incumbent;
they do not affect live binding while the candidate is pending. Declined
sensitive fields render exactly like other declines.

## Text, terms and layout

The fixed map owns 37 section field slots: the 39 worksheet fields minus
`terms.hash` and `entity.human_contact`. The two terms-location fields share the
specified sentence. Fixed header/parties/receipt frames may repeat identifying
values as the specification expressly requires; field coverage counts section
slots, not global occurrences of their values.

Publisher text is substituted unchanged into a logical block plan. PDF line
wrapping prefers word boundaries, with hard breaks only for overlong tokens.
No model, network, bind operation or render clock exists in the candidate
renderer. Unsupported font characters refuse rather than substitute characters.
Font bytes are pinned; dependency/font/layout changes require a new template
release and golden/review cycle.

The exact terms string is quoted without regeneration or paraphrase and checked
against the record's terms hash. Because PDF text operators are not plaintext
bytes, the PDF also embeds `terms-exact.txt` with the original UTF-8 bytes. The
test extracts that attachment and proves exact byte equality and the terms hash.
Visual layout/text extraction is not falsely described as plaintext byte
identity. Creation/modification metadata dates are fixed to bound_at (PDF date
precision is seconds), including the embedded terms file's dates.

## Acceptance and reproduction

    pnpm --filter @workspace/api-server exec tsx --test tests/agreement-template.test.ts
    pnpm --filter @workspace/api-server run test
    pnpm --filter @workspace/handshake run test
    pnpm run typecheck

The actual filed `826204a4` record is the demonstration fixture. The golden
generator is explicit and offline; ordinary tests never update expected files:

    pnpm --filter @workspace/api-server exec tsx tests/agreement-template-golden.ts --write-golden

The tests cover its byte-for-byte golden comparison, 100 complete renders,
field-slot and extracted-PDF-line isolation, every DEEP decline, fixed-map
coverage/order, identifier/metric cases, footer/metadata, exact embedded terms,
named refusals, strict launch-claim extension, the review gate, and byte-identical
incumbent PDF/JSON delegation. A changed-answer isolation fixture is deliberately
renderer-only, not a newly validated bound record: a genuine rebind necessarily
changes its declaration hash and corresponding identity/receipt/footer slots.

# Signed carried-answer launch — receiving contract

This is the receiving addition to the existing launch/return contract. It changes
neither PRIME's launch key nor the kernel release/pin.

## PRIME → Handshake (server to server)

`POST /api/handshake/handoffs/{handoff_id}/launch`

JSON: `{ "launch_envelope": "<compact JWS>" }`.

Verification uses the existing registered PRIME trust and existing VEX-LAUNCH
verifier: EdDSA, kid `vex-prime-launch-1`, typ `VEX-LAUNCH`,
aud `512-handshake`, matching handoff, valid iat/exp (1800-second launch lifetime),
UUID jti, and the existing exact return-destination origin/path checks.

The optional `answers` claim is an object of canonical field IDs to strings.
Unknown IDs or any invalid supplied value refuse the entire launch, before a
database write. Values follow the declaration form's length, line, enum, email,
HTTP(S) address, fingerprint and fixed-preset rules. String-only answers cannot
satisfy identifier verification/evidence or metric as-of-date controls; those
require completion in the form and are refused if sent without that metadata.
Missing answers are not inferred.

Success: **202** `{ "pickup_token": "<43-character base64url token>" }`.

The token is 32 cryptographically random bytes. Only its SHA-256 hash is stored,
with a ten-minute expiry and single-use state in the existing delivery metadata.
The verified launch and original signed envelope stay server-side. A repeated or
conflicting launch returns 409, never another token. Use a new handoff after a
lost launch response; this endpoint does not retain recoverable plaintext tokens.

Refusals: 400 malformed request/path, 401 invalid/expired/substituted/wrong-handoff
launch, 422 unknown/invalid carried answer, 409 existing handoff, 503 unavailable
trust. No failed launch registers answers.

## PRIME → browser

Open Handshake with:

`/?handoff=<handoff_id>#pickup_token=<pickup_token>`

No declaration answer, launch envelope, account ID or return destination belongs
in that address. The fragment is removed with replaceState immediately, before
the exchange request. Existing address parameters `launch_envelope`, `carried`,
`carried_sig`, `prefill_name`, `prefill_email`, `prefill_entity_type`, `account_id`,
`return_url`, `handoff_id` and `handoff_ref` are not launch inputs to the page.

## Browser → Handshake (one time)

`POST /api/handshake/handoffs/{handoff_id}/pickup`

JSON: `{ "pickup_token": "<token>" }`.

Success: **200**:

```json
{
  "handoff_id": "<handoff_id>",
  "delivery_id": "<UUID>",
  "answers": { "<canonical ID>": "<answer>" },
  "access_token": "<new, separate 43-character capability>"
}
```

A transaction locks the handoff row; exactly one exchange can consume the token.
The original launch is reverified before consumption. The new capability is also
stored as a hash, never plaintext on the server. The handoff ID alone returns no
answers. Missing token: 400. Unknown, wrong, expired or consumed pickup: 401.
Responses are not cached. Signed envelopes are never returned to the browser.

The separate capability authorizes completion and existing delivery/document
reads; it is not another pickup. The browser keeps it in session storage, while
the edited draft/provenance/history are isolated by handoff in local storage.
Reload after successful pickup uses the local edited draft, not a second exchange.
Failed pickup opens a blank editable form with `No carried answers arrived.`

The page applies every accepted canonical ID to the same-named form field,
labels it `Carried from VEX PRIME`, leaves it editable, and leaves final consent,
terms confirmation and retrieval attestation unset.

## The eleven PRIME-supplied IDs

| PRIME canonical ID | Declaration field |
|---|---|
| artifact_name | artifact_name — What are you offering? |
| accountable_party | accountable_party — Accountable person / organization |
| entity.accountable_human | entity.accountable_human — Accountable person + title |
| entity.human_contact | entity.human_contact — Accountable party contact email |
| entity.legal_type | entity.legal_type — Legal entity type |
| access | access — Who may take part? |
| exit_notice | exit_notice — How does a party leave? |
| terms.reference_uri | terms.reference_uri — Terms address |
| terms.version | terms.version — Terms version |
| change.notice_method | change.notice_method — How are changes announced? |
| escalation_contact | escalation_contact — Human contact email |

All 39 canonical IDs have same-ID mappings. `entity.human_contact` is now an
independent editable control when carried; it is no longer silently discarded.
If explicitly supplied, its own edited value is bound. The ordinary standalone
flow retains its existing escalation-email fallback when no independent contact
has been stated.

## Completion and compatibility

The browser sends `{ access_token, handoff_id, snapshot }` to the existing
`POST /api/handshake/completions`. The server authenticates the separate capability
against that handoff and reverifies its stored signed launch, including expiry.
Documents still hold at bind until PRIME issues its signed delivery command.
No consent, sending or filing is implied by pickup.

The incomplete `/api/handshake/launches` and `/launches/resolve` routes and
`handoff_ref` completion input have been removed. Their old records have not been
rewritten or deleted. An old unbound partial launch needs a fresh handoff for this
new pickup flow. The original signed `/api/handshake/launch` API remains for
existing non-address callers; the page does not read envelopes from the address.

This contract is wired in the workspace. Publishing and genuine PRIME acceptance
are separate operator acts.

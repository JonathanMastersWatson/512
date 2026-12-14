# Local service wire contract — build and test authority

Source: JonathanMastersWatson/512, implementation/INTEGRATING.md,
commit 3819e4e3. Source Git blob: f81be00cd1724b1516e263845e7e4b1e2debb028.
The verbatim Keys part and sections 1–7 follow. Build and runtime use local
contracts only; no step fetches this repository document.

<!-- BEGIN FILED CONTRACT -->
### Keys — the two keypairs

*Why this exists: the two sides have never met and share no login,
no session and no trusted channel — so each proves who it is by
signing, and each checks the other's signature against a public key
it already holds. A signature can be checked by anyone and forged by
no one; that is what lets two strangers' machines trust each other's
messages without trusting the path the messages travelled.*

| Key | Key id (`kid`) | Held by | Used for |
|---|---|---|---|
| Platform launch key | `vex-prime-launch-1` | The platform (private half server-side only) | Signing the launch envelope (§2), the delivery command (§5) and the status envelope (§6). |
| Service return key | `512-handshake-return-1` | The service (private half server-side only) | Signing the return (§3). The service presents this key's public half at its identity endpoint (§1). |

Key material rules, both sides:

- Public keys are raw 32-byte Ed25519 keys, encoded **base64url
  without padding**.
- A key's **fingerprint** is the first **16 lowercase hexadecimal
  characters of the SHA-256 of the decoded 32 public-key bytes** —
  never of the encoded string.
- Private keys are generated and held **server-side inside their own
  application**. They never pass through a user interface, a settings
  form, a browser, code, or chat. The only key material that ever
  crosses a screen is a public key and its fingerprint.
- Each side learns the other's public key by configuration, never by
  trusting a value the counterparty sends mid-exchange: the platform
  fetches the service's public key from the service's identity
  endpoint (§1) and an accountable person confirms the fingerprint as
  a recorded act; the service reads the platform's origin and launch
  public key from its own server configuration.
- Production state, honestly: as of this filing the production keys
  are **not yet provisioned** in either deployed application; every
  proof above ran on workspace or ephemeral keys.

### 1. Service identity endpoint

*Why this exists: a platform should not have to take a service's word
for which key it answers for, typed into a form by hand. The service
publishes its own name card — who it is, which key it signs returns
with, and the fingerprint a person can confirm — so the platform
fetches the facts from the service itself, and the person's job is
reduced to one checkable act: does this fingerprint match?*

How a platform discovers what a service is and which return key it
answers for. Public, unauthenticated, read-only.

```
GET {service_base}/api/handshake/identity
→ 200, application/json, Cache-Control: no-store
```

All fields are present in every state:

| Field | Value |
|---|---|
| `service_display_name` | string — the service's name (reference: `"512 Handshake"`) |
| `base_url` | string \| null — the service's own public base URL, normalised (HTTPS, no trailing slash) |
| `base_url_state` | `"configured"` \| `"not_configured"` \| `"invalid"` |
| `return_key_id` | string — `"512-handshake-return-1"` |
| `key_state` | `"provisioned"` \| `"not_provisioned"` \| `"invalid"` |
| `public_key` | string \| null — the return key's public half (base64url, raw 32 bytes); null unless `key_state` is `"provisioned"` |
| `public_key_format` | `"ed25519-raw-32-base64url"` |
| `fingerprint` | string \| null — per the fingerprint rule above; null unless provisioned |
| `fingerprint_format` | `"sha256-raw-key-hex-first-16"` |
| `kernel_version` | string — e.g. `"512-kernel/1.3.1"` |
| `kernel_pin` | string — the checksum paired with that version; check it against your phone book, never adopt it from here |

A platform that fetches this endpoint records the service as
**added**. The entry advances to **confirmed** only by the
accountable person's own act on the displayed fingerprint, and to
**verified** only after a real signed exchange succeeds against the
fetched key. A `not_provisioned` or `invalid` answer is displayed as
exactly that — never as a fetched key.

### 2. Launch envelope

*Why this exists: the platform already holds the facts the service
needs, so the person is never asked for them twice — but pushed
values are only worth anything if the service can prove they came
from the platform, unaltered, for this one session. So the launch
carries a signed envelope: who sent it, which handoff it opens, and
the one address the return may be delivered to. Nothing binds
silently, and the return's destination cannot be rewritten in
transit.*

How the platform opens a declaration session at the service, with
its values pushed in. The envelope is a **compact JWS** carried as
the `launch_envelope` query parameter, alongside the existing launch
parameters.

- Protected header: `alg` `"EdDSA"`, `typ` `"VEX-LAUNCH"`, `kid`
  `"vex-prime-launch-1"`.
- Claims, exactly: `handoff_id`; `return_destination` (the absolute
  URL of the platform's return endpoint, §3); `aud` `"512-handshake"`;
  `iat`; `exp` = `iat` + **1800** seconds; `jti` (UUID).
- The service verifies signature, audience and expiry before
  accepting any completion for the handoff. A bind performed outside
  a platform launch never claims to be filed with the platform.

### 3. The signed return

*Why this exists: at the moment of agreement, both sides must end up
holding the same thing — not two copies that might differ. So the
service writes the agreement documents once, hashes them, and signs
the return; the hashes are the identity of what was agreed, and any
later copy can be checked against them. And the return is held, not
sent: delivery waits for the accountable person's own command (§5),
so nothing files itself in the moment of binding.*

When the person binds, the service generates the agreement documents
**once** — three renderings of the one binding record: the human-speed
PDF, the machine-speed JSON, and the agreement VKO for agents — hashes
and stores all three, seals the return payload, and holds it in state
`awaiting_delivery_command`. Nothing is delivered at bind. Delivery
happens only on the platform's signed command (§5). The VKO is
composed from the binding record itself, never converted from the
PDF; it carries the six receipt values under `x_512_vko.receipt`
(its `declaration_hash` is the record hash) and the issued PDF and
JSON hashes under `x_512_vko.issued_artifacts`.

The return itself is a POST to the platform's return endpoint:

```
POST {platform}/api/vex/worksheet/handoffs/{handoff_id}/return
Content-Type: application/json
X-VEX-Key-Id: 512-handshake-return-1
X-VEX-Delivery-Id: <delivery_id>
X-VEX-Signature: <base64url, no padding>
```

- The signature is **Ed25519 over the raw transmitted body bytes** —
  no canonicalisation, no JWS. `X-VEX-Delivery-Id` must equal the
  body's `delivery_id`.
- Body (protocol `"vex-handshake-return/1"`): `delivery_id` (UUID);
  `handoff_id`; `receipt` — exactly the six platform-stored values
  `declaration_hash`, `terms_hash`, `bound_at`, `worksheet_ref`,
  `kernel_checksum`, `pinned_kernel_version` (the return contract
  above states what each is read from); `artifacts` — one entry per
  document: `{kind: "pdf" | "json" | "vko", artifact_id (UUID), sha256
  (lowercase hex), bytes, content_type}`; `manifest` —
  `{handoff_id, delivery_id, pdf_sha256, pdf_bytes, json_sha256,
  json_bytes, vko_sha256, vko_bytes}`, which must equal the `artifacts`
  entries. A return sealed by the current service always carries the
  VKO entries; a return already on record from before the VKO existed
  carries only the PDF and JSON entries and remains complete as it
  stands — nothing is re-sealed. Receipt
  hashes are **not** artefact hashes; do not confuse the two sets.

### 4. Artefact retrieval

*Why this exists: the platform should never have to trust an address
it was handed inside a message — a supplied address can point
anywhere. So the return carries only opaque references, and the
platform fetches the documents from its own configured address for
the service, then checks every byte against the hashes in the signed
return before it files anything. What gets filed is what was signed
for, or nothing.*

The payload carries opaque `artifact_id`s only — never URLs. The
platform fetches the documents itself, from its own configured
service base (no redirects, no other hosts):

```
GET {service_base}/api/handshake/handoffs/{handoff_id}/artifacts/{kind}
Headers: X-VEX-Handoff-Id, X-VEX-Delivery-Id
```

The service serves its stored bytes only for its own delivery, and
only within **24 hours** of the bind. The platform verifies byte
count and SHA-256 against the manifest and durably stores every
document **before** acknowledging.

**Supplementary VKO.** A handoff already filed whose original delivery
carried only the PDF and the JSON receives its VKO at this same route:
a `vko` request against a filed handoff holding no stored VKO is
answered by supplementary delivery (response header
`X-512-Delivery: supplementary`), composed against the existing
filing. The 24-hour window governs the original delivery only and is
not applied to the supplement.

**Acknowledgement.** Only after artefact storage, guard filing and
database commit does the platform answer
`200 {status: "filed", handoff_id, delivery_id}`. An exact repeat
(same `delivery_id`, identical bytes) answers
`200 {status: "already_filed"}` and files nothing twice; a different
return never overwrites a bound handoff. Refusals:
`400` malformed · `401` signature or unknown key ·
`404` unknown handoff · `409` conflict (bound with different values,
or a `delivery_id` reused with different bytes) ·
`422` guard refusal (with reason code; nothing filed).
A handoff already bound by the paste-back fallback with identical
six values acknowledges as `already_filed`; different values → `409`.

**Retries.** The service retries only on network failure, `408`,
`429` or `5xx`, with backoff of 1 minute, 5 minutes, 15 minutes,
1 hour, then manual retry from its delivery-status surface. The
delivery window is 24 hours from the bind; a `delivery_id` issued
in-window stays valid for retries. Automatic filings are recorded
with transport `service_return`; the legacy paste-back records
(`operator_paste`) are never reinterpreted. No return, on any path,
publishes anything or takes a channel live.

### 5. The delivery command

*Why this exists: some acts should happen only when a named person
decides they happen. Filing the agreement is one of them — so the
bind and the delivery are two separate acts, and the second needs a
signed order from the platform, given when the person presses Send.
The order is small and short-lived; the documents never travel with
it. What the person pressed is what the service can prove it obeyed.*

How the accountable person releases the held return: they press
**Send final 512-Receipt** in the platform, and the platform — never
the browser carrying documents — sends the service a signed command.
The button sends a command, never the cargo.

```
POST {service_base}/api/handshake/handoffs/{handoff_id}/delivery-command
Content-Type: application/json
Origin: <platform origin>
Body: { "command_envelope": "<compact JWS>" }
```

- Protected header: `alg` `"EdDSA"`, `typ` `"VEX-DELIVERY-COMMAND"`,
  `kid` `"vex-prime-launch-1"`.
- Claims, exactly: `handoff_id`, `aud` `"512-handshake"`, `iss`
  (the platform origin), `iat`, `exp`, `jti`. Lifetime **120
  seconds**, with a **30-second** future-clock allowance.
- The HTTP `Origin` header must equal the signed `iss`, and both
  must equal the origin in the service's own configuration. No
  browser bearer authorises this endpoint.
- Success: `202` with the delivery-status object — acceptance means
  the service will now send the held return. **`202` is not a filing
  confirmation**; the platform shows **Filed** only when its own
  filing completes (§4).
- Refusals: `400` malformed · `401` bad signature, key id, type,
  origin, claims, expiry or handoff mismatch · `404` unknown handoff
  · `409` not ready, already commanded, replay — including a
  registered-but-unbound handoff, which answers `409`
  `"Handoff is not bound yet."` · `410` the bound record's 24-hour
  window has expired · `503` trust configuration missing or invalid
  · `500` unexpected.

### 6. The bind-status read

*Why this exists: the platform's Send control must light up only
when there is genuinely something to send — which means the platform
needs a way to ask, and the answer has to be one it can trust: signed
for, by the platform itself. Just as important, the answer must be
truthful about the in-between states: a handoff that hasn't bound
yet says exactly that, never a dressed-up error. Controls built on
honest states don't lie to the person using them.*

How the platform learns whether a handoff has bound, so its Send
control lights only when there is something to send.

```
GET {service_base}/api/handshake/handoffs/{handoff_id}/status
X-VEX-Status-Envelope: <compact JWS>
Origin: <platform origin>
```

- Protected header: `alg` `"EdDSA"`, `typ` `"VEX-HANDOFF-STATUS"`,
  `kid` `"vex-prime-launch-1"`. Claims, exactly: `handoff_id`,
  `aud` `"512-handshake"`, `iss`, `iat`, `exp`, `jti` (UUID); the
  timing rules are §5's. `handoff_id` must match the path; `Origin`
  and `iss` must both exactly equal the configured platform origin
  (an HTTPS origin, no path, no trailing slash); the signature is
  verified against the platform launch public key in the service's
  configuration.
- Response: `{handoff_id, state, bound, bound_at, artifacts,
  message}`. States: `launched` · `generating` · `blocked` ·
  `awaiting_delivery_command` · `pending` · `failed` · `filed` ·
  `local`.
- A registered-but-unbound handoff answers truthfully:
  `200` with `state` `"launched"`, `bound` `false`, `bound_at` null,
  `artifacts` `[]`, message `"Verified VEX launch; awaiting bind."`
  — never an expiry error.
- Refusals: `400` malformed · `401` missing or invalid envelope,
  signature, purpose, key id, claims, origin, timing or handoff ·
  `404` unknown handoff (authenticated requests only) ·
  `503` trust configuration missing or invalid · `500` unexpected.
  Refusal bodies are `{error: string}`.
- The read is select-only, answers `Cache-Control: no-store`, and is
  not subject to the 24-hour delivery window. The platform's Send
  control enables only at `awaiting_delivery_command`; a `503` is
  surfaced to the person as the keys-not-provisioned state, in plain
  words.

### 7. What is not part of this contract

*Why this exists: the fastest way to wire two systems together
wrongly is to mistake a lookalike surface for the real one. This
section names the lookalike, so nobody builds against it by
accident.*

The service also keeps a delivery-status read for its **own browser
surface** (`GET /api/handshake/deliveries/{delivery_id}`, authorised
by a browser-held capability). It is the service's internal surface,
never transmitted to the platform, and no platform may build against
it. It is named here only so nobody mistakes it for the status read
in §6.
<!-- END FILED CONTRACT -->

Living code home of the 512 Handshake — source of truth; the Replit workspace syncs from here and the operator publishes.

# 512 Handshake

The 512 Handshake binds a publisher's seven-section declaration against the pinned 512 kernel, compiles deterministic agreement artifacts, and holds them for signed delivery to an adopting platform (VEX PRIME).

## Current Version & Pins

- **Kernel:** `512-kernel/1.3.3` (byte-identical vendored copy in `lib/kernel-512/`, pin `7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5` — the one kernel hash of record; 11 files / 119,761 bytes).
- **Agreement Template Canon (`agreement-template/`):**
  - `0.6` — **OF RECORD** for `headless` binds (10.5 pt parchment presentation, Fraunces fonts; operator-promoted, legal review deferred before go-live).
  - `incumbent` — **OF RECORD** for `browser_completion` binds.
  - `0.5` and `0.3` — **SUPERSEDED**.
- **Schema PRIME Core:** `core.v5.json` (SHA-256 `c4ca5e7f02efa782f28ff3baf6c83aae2dfa91efe7039ea5ea15b8932a7e8c4d`), pinned and verified at runtime.

## Capabilities

- **Service Identity (`GET /api/handshake/identity`):** Returns JSON identity (return key ID `512-handshake-return-1`, Ed25519 public key, hex fingerprint, six BIP-39 `fingerprint_words`, `base_url` state, kernel version and pin), or a human-readable verification page when requested with `Accept: text/html`. On an empty store, the Ed25519 return key provisions once at startup and persists in PostgreSQL.
- **Signed Launch & Headless Bind (`POST /api/handshake/handoffs/:handoff_id/launch`):** Verifies the platform's EdDSA `VEX-LAUNCH` JWS against the registered platform key and origin. Every refusal returns `{ code, error }` with a stable machine code and a plain sentence.
  - **Headless mode (`declaration_complete: true`):** Validates all CORE and DEEP answers (including explicit DEEP declines, metrics, and identifier verification rules) plus signed `consent`, compiles and checks the bind record through the pinned kernel, hosts Door 1 generated terms at `/api/handshake/terms/:terms_id` (or verifies Door 2 publisher-hosted terms), and generates three deterministic artifacts held at `awaiting_delivery_command`:
    1. **Agreement PDF** (rendered from `agreement-template/` under the version of record for the bind path).
    2. **Agreement JSON** (Schema PRIME document with `x_512_handshake` receipt, kernel record, exact terms, and additive blocks).
    3. **Agreement VKO** (Schema PRIME core VKO deterministically composed from the binding record, carrying the six receipt values and issued PDF/JSON SHA-256 hashes).
  - **Standalone / Browser mode:** Issues a single-use `pickup_token` exchanged via `POST /api/handshake/handoffs/:handoff_id/pickup` (`/?handoff=<id>#pickup_token=<token>`).
- **Additive Declaration Claims (kernel and 512-Receipt unchanged):**
  - **`official_details` (PR #18):** Account-level publisher legal details (`legal_entity_name`, `jurisdiction`, `registration_number`, `tax_number`, `business_licence_number`, `serial_titles: [{ title, issn }]` with `####-####` ISSN validation). Stored with the snapshot, carried in `x_512_handshake.official_details`, and appended as an "as bound" PDF page.
  - **`capacities` (PR #20):** Standing capacity declarations (currently `publish_on_behalf_of_named_principals`). Stored with the snapshot, carried in `x_512_handshake.capacities` with fixed statement text, and appended as an "as bound" PDF page.
- **Signed Return Delivery & Artifact Retrieval:** Held artifacts remain unpublished until VEX PRIME sends a signed `POST /api/handshake/handoffs/:handoff_id/delivery-command`, after which the persistent outbox delivers the signed return and serves artifacts via `GET /api/handshake/handoffs/:handoff_id/artifacts/:kind` (`pdf`, `json`, `vko`, including supplementary VKO delivery for historical filed binds).

## Repository Layout

- `agreement-template/` — Canon home for the 512 Agreement (`CANON.md`, `FIELD-MAP.json`, `PRESENTATION.md`, `VERSIONS.md`, `CHANGELOG.md`, `fonts/`).
- `artifacts/api-server/` — Express 5 API server, launch/return auth, headless bind, document & VKO generation, App Storage persistence, and test suites.
- `artifacts/handshake/` — React + Vite standalone declaration UI, kernel contract tests, demo presets, and Schema PRIME core copy.
- `lib/kernel-512/` — Vendored, hash-verified 512 kernel (`512-kernel/1.3.3`). Do not edit directly.
- `lib/db/` — PostgreSQL Drizzle ORM schema (`handshake_deliveries`, `handshake_return_keys`).
- `lib/api-spec/`, `lib/api-zod/`, `lib/api-client-react/` — OpenAPI contract and generated Zod/React Query clients.

## Commands

- `node lib/kernel-512/scripts/source-integrity.mjs verify` — verify vendored kernel integrity
- `pnpm --filter @workspace/api-server run typecheck` — typecheck API server
- `pnpm --filter @workspace/api-server run build` — bundle API server and verify copied canon assets
- `pnpm --filter @workspace/api-server test` — run backend suites (return, startup key, identity, headless bind, canon/golden, VKO, launch refusals, official details, standing capacities)
- `pnpm --filter @workspace/handshake test` — run kernel contract, service, model acceptance, demo/export, frontend protocol, and launch-answer mapping suites

## Related Documentation

- `agreement-template/VERSIONS.md` & `agreement-template/CHANGELOG.md` — template registry and version history
- `../INTEGRATING.md` — full wire contract for adopting platforms
- `../HOW-IT-WORKS.md` — end-to-end architecture overview
- `replit.md` — workspace operations and Replit environment notes

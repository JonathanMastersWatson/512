# 512 Handshake

Declaration and agreement-binding service built on the pinned `512-kernel/1.3.3` library. Supports both headless server-to-server binds from VEX PRIME and standalone browser declarations, producing deterministic Agreement PDF, Schema PRIME Agreement JSON, and composed Schema PRIME VKO artifacts.

## Run & Operate

- Managed workflows (run via Replit Workflows, not root `pnpm dev`):
  - `artifacts/api-server: API Server` — `pnpm --filter @workspace/api-server run dev` (Express 5 API on `/api`)
  - `artifacts/handshake: web` — `pnpm --filter @workspace/handshake run dev` (React + Vite UI on `/`)
- Verification commands:
  - `node lib/kernel-512/scripts/source-integrity.mjs verify` — verify byte-identical kernel (`512-kernel/1.3.3`, 11 files, 119,761 bytes)
  - `pnpm --filter @workspace/api-server run typecheck` — API server TypeScript check
  - `pnpm --filter @workspace/api-server run build` — build API server and verify `agreement-template/` asset copy hashes
  - `pnpm --filter @workspace/api-server test` — run all backend test suites
  - `pnpm --filter @workspace/handshake test` — run foundation, service, model acceptance, demo/export, frontend protocol, and launch-answer mapping suites
  - `pnpm --filter @workspace/api-spec run codegen` — regenerate OpenAPI Zod schemas and React Query hooks
  - `pnpm --filter @workspace/db run push` — push Drizzle schema changes (dev only)
- Environment variables & secrets (names only):
  - `DATABASE_URL` — PostgreSQL connection string
  - `PRIVATE_OBJECT_DIR` — App Storage private directory for generated terms and stored agreement artifacts
  - `HANDSHAKE_PUBLIC_BASE_URL` — HTTPS public base URL required in deployment for hosting Door 1 generated terms and reporting `base_url` on `/api/handshake/identity`
  - `HANDSHAKE_PROVISION_RETURN_KEY` — optional developer fallback; when absent, the Ed25519 return key (`512-handshake-return-1`) auto-provisions once on an empty store; if set to a non-`"arm"` value, provisioning waits for `"arm"`

## Stack

- pnpm monorepo workspace, Node.js 24, TypeScript 5.9
- API: Express 5, esbuild ESM bundle (`dist/index.mjs`), Pino structured logging
- Frontend: React + Vite (`artifacts/handshake`)
- Storage: PostgreSQL + Drizzle ORM (`lib/db`) and Replit App Storage (`@google-cloud/storage`)
- Validation & Rendering: Zod (`zod/v4`), Ajv 2020 (Schema PRIME `core.v5.json`), `pdf-lib` + `@pdf-lib/fontkit` (Fraunces fonts)

## Where things live

- `agreement-template/` — Source-of-truth canon for the 512 Agreement (`CANON.md`, `FIELD-MAP.json`, `PRESENTATION.md`, `VERSIONS.md`, `CHANGELOG.md`, `fonts/`). Promotion is a registry edit in `VERSIONS.md` + `CHANGELOG.md`, never a code change.
- `lib/kernel-512/` — Vendored `512-kernel/1.3.3` library and manifest. Never edit directly.
- `lib/db/src/schema/` — `handshake-handoffs.ts` (`handshake_deliveries`) and `handshake-return-keys.ts` (`handshake_return_keys`).
- `artifacts/api-server/src/routes/handshake.ts` — HTTP routes for identity, terms hosting, launch, pickup, completions, status, delivery command, artifact retrieval, and outbox worker.
- `artifacts/api-server/src/lib/` — Core service modules:
  - `handoff-auth.ts`, `platform-registration.ts`, `prime-identity.ts` — JWS verification and registered platform trust
  - `launch-receipt.ts`, `carried-answers.ts`, `headless-bind.ts` — Launch intake, answer validation, Door 1/Door 2 terms, and headless bind
  - `official-details.ts`, `standing-capacities.ts` — Additive `official_details` and `capacities` validation, JSON storage, and appended "as bound" PDF pages
  - `agreement-canon.ts`, `agreement-template-registry.ts`, `agreement-documents.ts`, `agreement-vko.ts`, `vko-supplement.ts` — Template registry, canon PDF renderer (v0.6), incumbent renderer, and deterministic VKO composer
  - `return-key-store.ts`, `service-identity.ts`, `fingerprint-words.ts`, `identity-page.ts`, `agreement-storage.ts`, `return-delivery.ts` — Key persistence, identity, storage, and signed return delivery
- `artifacts/handshake/src/` — Standalone seven-panel declaration UI, pickup flow, and demo presets.

## Architecture decisions

- **Living code home:** `JonathanMastersWatson/512` (`implementation/handshake/` on `main`) is the source of truth; this Replit workspace syncs from it and the operator publishes.
- **Pinned kernel (`512-kernel/1.3.3`):** Preserved byte-identically to the approved release archive (SHA-256 `7a2b3fc3ca5cfa606ada5df0e81d69061fe8e2f7008e1879981aca2b00393591`, pin `7b08c024b77a24830c15e7952d6e54bed383aa960f4c74a71ff95ce51f4d80f5` — the one kernel hash of record). Historical `1.3.2` and `1.3.1` records remain verifiable as named legacy pairs.
- **Pinned Schema PRIME (`core.v5.json`):** Verified against SHA-256 `c4ca5e7f02efa782f28ff3baf6c83aae2dfa91efe7039ea5ea15b8932a7e8c4d` on every Agreement JSON and VKO generation; never forked or edited locally.
- **Scoped Template Registry:** `agreement-template/VERSIONS.md` governs template selection by bind path (`0.6` OF RECORD for `headless` binds with legal review deferred before go-live; `incumbent` OF RECORD for `browser_completion` binds). Filed agreements are immutable and never re-rendered.
- **Additive Envelope Claims:** `official_details` and `capacities` travel beside the seven sections in the signed launch envelope, are stored in `x_512_handshake`, and append "as bound" PDF pages without touching the kernel, the 512-Receipt, or `agreement-template/CANON.md`.
- **Named Refusals:** All launch-route refusals return `{ code, error }` with a stable machine code and one plain sentence; service-side 5xx refusals are logged by code without exposing secrets.

## User preferences

- Execute only explicitly requested work. Do not propose or queue extra tasks.
- Preserve canonical invariant text and pinned kernel/schema hashes exactly.
- Publishing and production arming are always the operator's act.

## Known baselines & gotchas

- Running `pnpm run typecheck` at the workspace root currently reports one pre-existing frontend error in `artifacts/handshake/src/components/ReturnDeliveryStatus.tsx(44,75)` (`TS2345`: `"vko"` vs `"pdf" | "json"`). `pnpm --filter @workspace/api-server run typecheck` passes cleanly.
- In `pnpm --filter @workspace/api-server test`, one pre-existing failure is known in `tests/handshake-return.test.ts:555` (`HTTP completion, launch replay, outbox, callback retrieval, reload and conflict sabotage`, `500 !== 200`).
- `build.mjs` copies `agreement-template/` into `artifacts/api-server/dist/agreement-template/` and verifies every file's SHA-256; always run the API build (or restart the API Server workflow) after canon updates.

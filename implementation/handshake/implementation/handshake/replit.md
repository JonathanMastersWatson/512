# 512 Handshake

A local-only, seven-panel declaration service using the byte-identical 512 kernel, explicit Review decline sweeps, exact terms fingerprints, and versioned bind records.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm --filter @workspace/handshake test` — kernel byte checks, original foundation module, service assertions, model acceptance scenario
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

_Populate as you build — short repo map plus pointers to the source-of-truth file for DB schema, API contracts, theme files, etc._

## Architecture decisions

- Preserve the imported kernel library byte-identically to the operator-approved 1.3.0 ZIP (SHA-256 `6c338d936a9f4d6926c7c68e7592dcee6c51f48761e0920549807d3986a67fad`). Expected self-verification checksum: `862a91cebca4201cc67270c6144cba9c4a7cd797d2c5e02604daa2bae3f2d1fd`. A different running-service checksum is a STOP condition. **Why:** the operator explicitly chose this supplied release despite its differing from the earlier ZIP/checksum values. Do not revert to the earlier `b851d459…822d370` target without new authorization.
- Verify source-file bytes with the release's `scripts/source-integrity.mjs verify`, not by regenerating its manifest. **Why:** runtime integrity validates the carried manifest, while disk verification detects source-file changes; both checks are required to preserve the approved release.
- Do not retag or rewrite old records to make them pass a new release. The supplied 1.3.0 validator rejects 1.2.0 records by kernel-version equality even though their checksum is listed as supported. **Why:** the upgrade probe confirmed that the original hash stays valid but full validation/growth fails; changing a bound payload would destroy its original identity. Resolve compatibility through an authorized release/approach, not a hidden validation bypass.
- The user's resolution keeps the full canonical bind shape using a deliberate Review decline sweep, not automatic declines. **Why:** the original compiler requires all 39 canonical fields, while never-added detail must not become unanswered homework during panel completion.
- Door 1 is generated terms; Door 2 is existing terms. Canonical enum values govern over the older menu's alternative labels. **Why:** the user explicitly resolved both conflicts without authorizing kernel/definition changes.
- Depth counts explicitly added details, including individually declined additions; sweep count is separate. **Why:** a core-only declaration must remain honestly labeled HANDSHAKE.
- No accounts, login, buy side, dark theme, word-pack/profile features, URL handoff, generated-terms hosting, or invented witness. **Why:** the user made these explicit V1 exclusions.
- Browser walkthrough evidence must not be inferred from unit/model tests. Current acceptance gaps are recorded in `docs/acceptance.md` and `docs/not-done.md`.

## Product

_Describe the high-level user-facing capabilities of this app once they exist._

## User preferences

- Execute only explicitly requested work. Do not propose or queue extra tasks.
- Report any change to the acknowledged implementation file list BEFORE making that change.
- Preserve canonical invariant text exactly wherever displayed.

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

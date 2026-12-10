# THE 512 AGREEMENT — TEMPLATE VERSIONS (registry)

This file is the registry of agreement template versions. The JSON block below is
the registry itself: the renderer and the bind gate read it, and nothing else.
Promotion, supersession and review outcomes are recorded by editing that block
(and adding a CHANGELOG.md entry) — never by changing code.

Rules the registry enforces:
- Exactly one version is OF RECORD for each bind path: `headless` (a bind that
  arrives by launch envelope from VEX PRIME and carries the envelope's signed
  consent) and `browser_completion`. An OF RECORD entry's `scope.bind_paths` names
  the paths it governs; an entry with no scope governs every path. A bind's path is
  read from the bind itself: the signed consent preserved with its snapshot, or
  none. No other selection input exists. New binds render under the version of
  record for their path; filed agreements are never re-rendered.
- A canon version names the SHA-256 of `CANON.md`, `FIELD-MAP.json` and
  `PRESENTATION.md` it was approved as. The renderer refuses to render a version
  whose recorded hashes differ from the files on disk, so neither the words nor the
  dress can drift without a new version.
- The canon folder holds the words and dress of one canon version at a time: the
  newest. A superseded canon version keeps its recorded hashes as history; its files
  stay recoverable from the repository's history, and filed agreements stand as rendered.
- A version is selectable for new binds only when it is OF RECORD and either its
  legal review is PASS, or the operator's promotion decision is recorded with legal
  review DEFERRED (the operator's standing pattern, 2026-11-18). DEFERRED is never
  recorded as PASS, and is never waived: it remains required before go-live.
- A refusal by the version of record is spoken by its own name. It never falls back
  to another version.

## Summary

| Version | Status | Bind paths | Decision | Legal review |
| --- | --- | --- | --- | --- |
| 0.6 | OF RECORD (scoped) | headless | 0.5's words and map; body type 10.5 pt (operator request, 2026-12-10) | DEFERRED — required before go-live, not waived |
| 0.5 | SUPERSEDED | — | Language approved 2026-11-28; of record for headless binds 2026-11-28 to 2026-12-10; superseded by 0.6 | DEFERRED — required before go-live, not waived |
| incumbent | OF RECORD (scoped) | browser_completion | Incumbent label-and-value renderer, retained for browser completions | None asserted |
| 0.3 | SUPERSEDED (never of record) | — | Promotion ruled 2026-11-18; execution blocked; replaced as candidate by 0.5, 2026-11-28 | DEFERRED — never passed |

Version 0.4 is not used: that number is the specification's revision
(AGREEMENT-TEMPLATE-SPEC-2026-11-16, v0.4), not a template release.

## Scope of 0.6 (as of 0.5 before it), and each blocker against the path it blocks

| Bind path | Template of record | Blocker | Effect |
| --- | --- | --- | --- |
| Headless — launch envelope from VEX PRIME, signed consent in the envelope's metadata | 0.6 | A valued sensitive identifier whose value the pinned kernel did not retain cannot be rendered. | That bind is refused by name, `AGREEMENT_IDENTIFIER_VALUE_NOT_RETAINED`. It does not fall back to the incumbent. |
| Browser completion | incumbent | Browser completions carry no signed consent; the canon template will not assert consent evidence that was not preserved. A valued sensitive identifier the pinned kernel did not retain would also be unrenderable under 0.6. | The incumbent stays of record for this path until browser completions carry signed consent. |

Moving browser completions to the canon template is a registry act (scope edits below plus a
CHANGELOG entry), once browser completions carry signed consent.

## Registry

```json
[
  {
    "version": "0.6",
    "status": "OF RECORD",
    "scope": {
      "bind_paths": [
        "headless"
      ],
      "reason": "Supersedes 0.5 for headless binds (operator request 2026-12-10): launch-envelope binds from VEX PRIME carrying the signed consent in the envelope's metadata."
    },
    "renderer": "canon",
    "canon_sha256": "a20e64ed21027c85c2bd6993f1002b6e10a7e41d8beee11df4cf3eee00d97b67",
    "field_map_sha256": "61a4cc1518d9dab8e30a575fc5374d0b621eead31ad50e0b0f32bb28a2e961d0",
    "presentation_sha256": "cb13fc3d1f469742b7468c11e8c77a7c030fe0b29a09cba04dcbe5a6da008fa6",
    "decision": {
      "by": "operator",
      "date": "2026-12-10",
      "text": "Dress change only: body type reduced from 11.25 pt to 10.5 pt (the pages' serif reading size, .aside ol 14px), at operator request 2026-12-10, for a more elegant document. Words (CANON.md) and field map unchanged from 0.5."
    },
    "legal_review": {
      "state": "DEFERRED",
      "required_before": "go-live",
      "reviewer": null,
      "date": null,
      "outcome": null
    },
    "blockers": [
      {
        "path": "headless",
        "blocker": "valued sensitive identifier not retained by the pinned kernel",
        "effect": "refused by name: AGREEMENT_IDENTIFIER_VALUE_NOT_RETAINED; no fallback"
      },
      {
        "path": "browser_completion",
        "blocker": "no signed consent carried",
        "effect": "incumbent remains of record for this path"
      },
      {
        "path": "browser_completion",
        "blocker": "valued sensitive identifier not retained by the pinned kernel",
        "effect": "would be unrenderable under 0.6"
      }
    ]
  },
  {
    "version": "0.5",
    "status": "SUPERSEDED",
    "renderer": "canon",
    "canon_sha256": "a20e64ed21027c85c2bd6993f1002b6e10a7e41d8beee11df4cf3eee00d97b67",
    "field_map_sha256": "61a4cc1518d9dab8e30a575fc5374d0b621eead31ad50e0b0f32bb28a2e961d0",
    "presentation_sha256": "4c9e9c7877766b2315015a82ba0d160a5ed857af300ef84f03826b38774da219",
    "decision": {
      "by": "operator",
      "date": "2026-11-28",
      "text": "Template language approved in full (commission of 2026-11-28). Promoted to template of record for headless binds (operator decision 2026-11-28). Parchment presentation adopted (operator ruling 2026-11-28). Superseded for headless binds by 0.6 on 2026-12-10; filed agreements stand as rendered."
    },
    "legal_review": {
      "state": "DEFERRED",
      "required_before": "go-live",
      "reviewer": null,
      "date": null,
      "outcome": null
    },
    "blockers": [
      {
        "path": "headless",
        "blocker": "valued sensitive identifier not retained by the pinned kernel",
        "effect": "refused by name: AGREEMENT_IDENTIFIER_VALUE_NOT_RETAINED; no fallback"
      },
      {
        "path": "browser_completion",
        "blocker": "no signed consent carried",
        "effect": "incumbent remains of record for this path"
      },
      {
        "path": "browser_completion",
        "blocker": "valued sensitive identifier not retained by the pinned kernel",
        "effect": "would be unrenderable under 0.5"
      }
    ]
  },
  {
    "version": "incumbent",
    "status": "OF RECORD",
    "scope": {
      "bind_paths": [
        "browser_completion"
      ],
      "reason": "Browser completions carry no signed consent, and a valued sensitive identifier the pinned kernel did not retain cannot be rendered under the canon template; the incumbent stays of record for this path."
    },
    "renderer": "incumbent",
    "decision": {
      "by": "service",
      "date": null,
      "text": "Incumbent label-and-value renderer retained; no new review asserted. Scoped to browser completions by operator decision 2026-11-28."
    },
    "legal_review": {
      "state": "NONE_ASSERTED",
      "required_before": null,
      "reviewer": null,
      "date": null,
      "outcome": null
    }
  },
  {
    "version": "0.3",
    "status": "SUPERSEDED",
    "renderer": "v0.3",
    "decision": {
      "by": "operator",
      "date": "2026-11-18",
      "text": "Promotion ruled; execution blocked on two upstream fixes; replaced as candidate by 0.5 on 2026-11-28. Never of record."
    },
    "legal_review": {
      "state": "DEFERRED",
      "required_before": "go-live",
      "reviewer": null,
      "date": null,
      "outcome": null
    }
  }
]
```

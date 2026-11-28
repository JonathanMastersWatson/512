# THE 512 AGREEMENT — TEMPLATE VERSIONS (registry)

This file is the registry of agreement template versions. The JSON block below is
the registry itself: the renderer and the bind gate read it, and nothing else.
Promotion, supersession and review outcomes are recorded by editing that block
(and adding a CHANGELOG.md entry) — never by changing code.

Rules the registry enforces:
- Exactly one version is OF RECORD. New binds render under it; filed agreements
  are never re-rendered.
- A canon version names the SHA-256 of `CANON.md` and `FIELD-MAP.json` it was
  approved as. The renderer refuses to render a version whose recorded hashes
  differ from the files on disk, so the words cannot drift without a new version.
- A version is selectable for new binds only when it is OF RECORD and either its
  legal review is PASS, or the operator's promotion decision is recorded with legal
  review DEFERRED (the operator's standing pattern, 2026-11-18). DEFERRED is never
  recorded as PASS, and is never waived: it remains required before go-live.

## Summary

| Version | Status | Decision | Legal review |
| --- | --- | --- | --- |
| 0.5 | PENDING REVIEW — promotion blocked | Language approved by the operator, 2026-11-28 | DEFERRED — required before go-live, not waived |
| 0.3 | SUPERSEDED (never of record) | Promotion ruled 2026-11-18; execution blocked; replaced as candidate by 0.5, 2026-11-28 | DEFERRED — never passed |
| incumbent | OF RECORD | Incumbent label-and-value renderer, retained | None asserted |

Version 0.4 is not used: that number is the specification's revision
(AGREEMENT-TEMPLATE-SPEC-2026-11-16, v0.4), not a template release.

## 0.5 — promotion state by bind kind

v0.5 promotes to OF RECORD by a registry act alone (status edits below plus a
CHANGELOG entry; no rebuild), once both upstream fixes have landed:

| Bind kind | v0.5 renderable? | Why |
| --- | --- | --- |
| Headless launch (signed consent carried) | Yes | Signed consent is preserved with the snapshot (proven live 2026-11-28, handoff 4f0d585c). |
| Browser completion | No — blocked | No signed consent is carried; v0.5 will not assert consent evidence that was not preserved. |
| Any bind carrying a sensitive identifier whose value the pinned kernel did not retain | No — blocked | v0.5 will not print an identifier value the record never retained (`AGREEMENT_IDENTIFIER_VALUE_NOT_RETAINED`). |

Upstream fixes required (a separate commission): consent-evidence preservation for
browser completions; identifier-value retention in the record.

## Registry

```json
[
  {
    "version": "0.5",
    "status": "PENDING REVIEW",
    "renderer": "canon",
    "canon_sha256": "a20e64ed21027c85c2bd6993f1002b6e10a7e41d8beee11df4cf3eee00d97b67",
    "field_map_sha256": "61a4cc1518d9dab8e30a575fc5374d0b621eead31ad50e0b0f32bb28a2e961d0",
    "decision": { "by": "operator", "date": "2026-11-28", "text": "Template language approved in full (commission of 2026-11-28)." },
    "legal_review": { "state": "DEFERRED", "required_before": "go-live", "reviewer": null, "date": null, "outcome": null },
    "promotion": {
      "state": "BLOCKED",
      "blocked_on": [
        "consent-evidence preservation for browser completions",
        "identifier-value retention in the record for sensitive identifiers"
      ],
      "renderable_bind_kinds": ["headless"],
      "blocked_bind_kinds": ["browser_completion", "sensitive_identifier_not_retained"]
    }
  },
  {
    "version": "0.3",
    "status": "SUPERSEDED",
    "renderer": "v0.3",
    "decision": { "by": "operator", "date": "2026-11-18", "text": "Promotion ruled; execution blocked on two upstream fixes; replaced as candidate by 0.5 on 2026-11-28. Never of record." },
    "legal_review": { "state": "DEFERRED", "required_before": "go-live", "reviewer": null, "date": null, "outcome": null }
  },
  {
    "version": "incumbent",
    "status": "OF RECORD",
    "renderer": "incumbent",
    "decision": { "by": "service", "date": null, "text": "Incumbent label-and-value renderer retained; no new review asserted." },
    "legal_review": { "state": "NONE_ASSERTED", "required_before": null, "reviewer": null, "date": null, "outcome": null }
  }
]
```

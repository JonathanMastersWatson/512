# THE 512 AGREEMENT — CANON CHANGELOG

Every revision to the canon (`CANON.md`, `FIELD-MAP.json`, `PRESENTATION.md` and its
fonts) and every registry act (`VERSIONS.md`), newest first. A change to the words or
the dress is an edit there, a new version entry in `VERSIONS.md` carrying the new file
hashes, and an entry here.

## 2026-12-10 — 0.6: body type reduced (dress only; supersedes 0.5 for headless binds)

- Operator request, 2026-12-10: the body text "feels too big" and the document should be
  more elegant. `PRESENTATION.md` now sets body, identity, bold and quoted lines at
  10.5 pt with a line height of 15.75 pt; 0.5 had 11.25 pt and 16.875 pt. The new size is
  the Handshake pages' own serif reading size (`.aside ol`, serif 14px, styles.css line
  135). Headings, title, footer, colours, rules and faces are unchanged.
- `PRESENTATION.md` SHA-256 `cb13fc3d1f469742b7468c11e8c77a7c030fe0b29a09cba04dcbe5a6da008fa6`. `CANON.md` and
  `FIELD-MAP.json` are unchanged: the plan text of the golden render is identical except
  for the version line, and the golden PDF was re-struck under 0.6.
- Registry: 0.6 is OF RECORD for headless binds and 0.5 is SUPERSEDED. The incumbent stays
  OF RECORD for browser completions. Legal review stays DEFERRED, required before go-live,
  not waived. Filed agreements are never re-rendered.

## 2026-11-28 — 0.5 promoted for headless binds; dressed in the parchment presentation

- Registry act (operator decision 2026-11-28): 0.5 is OF RECORD for headless binds,
  that is, launch-envelope binds from VEX PRIME that carry the signed consent in the
  envelope's metadata. The incumbent stays OF RECORD for browser completions.
  Reason: browser completions carry no signed consent, and a valued sensitive
  identifier the pinned kernel did not retain cannot be rendered under 0.5. Each
  blocker is named against the path it blocks in `VERSIONS.md`. On the headless path
  that second blocker is a named refusal (`AGREEMENT_IDENTIFIER_VALUE_NOT_RETAINED`),
  never a fallback to the incumbent. Legal review stays DEFERRED, required before
  go-live, not waived.
- Selection: a bind's path is read from the bind itself (the signed consent preserved
  with its snapshot, or none). The registry now holds exactly one OF RECORD version per
  bind path.
- Dress (operator ruling 2026-11-28): `PRESENTATION.md` added, with the parchment
  presentation and the Fraunces faces it embeds (`fonts/`, SIL OFL 1.1). SHA-256
  `4c9e9c7877766b2315015a82ba0d160a5ed857af300ef84f03826b38774da219`, recorded on
  0.5. This amends 0.5 before any agreement was filed under it: 0.5 was not of record
  for any path until this entry. The dress changes no word. `CANON.md` and
  `FIELD-MAP.json` are unchanged, and the plan text of the golden render is
  byte-identical. The golden PDF was re-struck under the dress.
- From here on, a change to `CANON.md`, `FIELD-MAP.json` or `PRESENTATION.md` is a new
  template version.

## 2026-11-28 — 0.5 registered (PENDING REVIEW, promotion blocked)

- `CANON.md` filed verbatim from the operator's approved template language
  (commission of 2026-11-28, Part 3). SHA-256
  `a20e64ed21027c85c2bd6993f1002b6e10a7e41d8beee11df4cf3eee00d97b67`.
- `FIELD-MAP.json` filed from AGREEMENT-TEMPLATE-SPEC-2026-11-16 (field → section
  map, CORE then DEEP, worksheet order) together with the canon grammar the
  renderer parses CANON.md by, so no canon wording lives in code. SHA-256
  `61a4cc1518d9dab8e30a575fc5374d0b621eead31ad50e0b0f32bb28a2e961d0`.
- Reason: the operator approved the template language on 2026-11-28. Legal review
  DEFERRED, required before go-live, not waived. Promotion blocked on the same two
  upstream fixes as 0.3 (browser-completion consent evidence; sensitive identifier
  value retention); renderable today for headless binds.
- 0.3 marked SUPERSEDED as candidate (never of record). Incumbent remains OF RECORD.

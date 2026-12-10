# THE 512 AGREEMENT — PRESENTATION (the dress)

The agreement PDF is set as an instrument, in the 512 agreement's own presentation:
the dress of the Handshake declaration pages. This file is part of the template. A
change to the dress is a template version change, registered and logged like a
change to the words. The JSON block below is the dress itself: the renderer reads
these values and nothing else. Dress never changes the words: the canon text, the
field map, the declines, the receipt and the slot plan are untouched by it.

Every value is taken from the Handshake's stylesheet,
`artifacts/handshake/src/styles.css`, and the faces it loads in
`artifacts/handshake/index.html`. CSS pixels convert to PDF points at 0.75 (CSS
reference pixel, 96 per inch, against 72 points per inch).

## Ground and ink

- Page ground: the warm cream paper, `--paper` `#f4f1ea` (styles.css line 11, the
  `html, body` background, line 31), filled edge to edge on every page.
- Ink: `--ink` `#1e2a33` (line 13), for all text of the document.
- Secondary ink: `--ink-3` `#7c868d` (line 15), for the footer strip only, as the
  pages set their small secondary text (`.field-id`, line 67).

## Type

- Face: the serif, `--serif` = Fraunces (line 26), in the two weights the pages load
  (`index.html` line 12: 400 and 600). Embedded as the static Fraunces 9pt text
  instances, Regular (400) and SemiBold (600), from the Fraunces project
  (github.com/undercasetype/Fraunces, commit 7ccdec31, `fonts/ttf/`), licensed under
  the SIL Open Font License 1.1 (`fonts/OFL.txt`). The text optical size is used
  because the document is set at text sizes. Body and headings are both serif.
- Body: the pages' serif reading text, the "Canonical invariants" list (`.aside ol`,
  serif 14px, line 135) → 10.5 pt, at the pages' line height 1.5 (line 31) → 15.75 pt.
  (0.5 set the body at the page body size, 15px → 11.25 pt; the operator asked for a
  smaller, more elegant setting on 2026-12-10.)
- Title ("512 AGREEMENT"): `.headline`, 32px, weight 600 (line 62) → 24 pt
  SemiBold, line height 1.2, centred.
- Identity block (the header's lines under the title): body size, centred, set
  beneath a hairline rule.
- Section headings: letterspaced small caps, as the pages set their section labels:
  `.addable h3`, 13px, `letter-spacing: .08em`, `text-transform: uppercase`
  (line 93) → 9.75 pt, tracked 0.08 em, in capitals, serif SemiBold. The canon's
  headings are already in capitals, so small caps here are those capitals at the
  label size. Each section's opening words follow as body prose.
- Bold canon lines ("What is not stated here is not promised."): SemiBold, body size.
- Footer strip: `.field-id`, 11px (line 67) → 8.25 pt, secondary ink, wording as the
  canon's footer line.

## Rules

- Hairline rules in `--rule` `#d9d3c6` (line 16), 1px (the pages' `border: 1px
  solid var(--rule)`, e.g. `.card` line 64) → 0.75 pt.
- One beneath the title, above the identity block; one between each of the
  document's parts (above every part heading: the parties, sections 1–7, the exact
  terms, the return receipt); one above the footer strip on every page.
- No other ornament. No new colours, faces or marks.

## Spacing and layout (fixed by the template)

- A4 page, 595.28 × 841.89 pt. Text block 56 pt from the left and right edges, 64 pt
  from the top; the footer strip sits 32 pt from the bottom.
- A blank line in the canon is a 7 pt paragraph gap; a part opens with 12 pt above its
  rule and 10 pt between the rule and its heading.
- Lines break only at spaces, by measured width; a word longer than the line breaks at
  the edge. No hyphenation, no justification, no kerning tables: layout is fixed by
  the template and the embedded fonts, so the same record gives the same bytes.

```json
{
  "format": "512-agreement-presentation/1",
  "page": { "width": 595.28, "height": 841.89, "margin_x": 56, "margin_top": 64, "footer_baseline": 32 },
  "colors": { "ground": "#f4f1ea", "ink": "#1e2a33", "ink_secondary": "#7c868d", "rule": "#d9d3c6" },
  "fonts": {
    "regular": { "file": "fonts/Fraunces9pt-Regular.ttf", "sha256": "54f7ec6290e8ddb967e1ebddd2cadb706d6b448254e3489c04f2bcd265db5fa2" },
    "semibold": { "file": "fonts/Fraunces9pt-SemiBold.ttf", "sha256": "b0959bfeb942f2a4dcd929a728f8010e4e5369b709c894a592a0bf5e454fc451" }
  },
  "styles": {
    "title": { "font": "semibold", "size": 24, "leading": 28.8, "align": "center", "tracking": 0 },
    "identity": { "font": "regular", "size": 10.5, "leading": 15.75, "align": "center", "tracking": 0 },
    "heading": { "font": "semibold", "size": 9.75, "leading": 14, "align": "left", "tracking": 0.08 },
    "body": { "font": "regular", "size": 10.5, "leading": 15.75, "align": "left", "tracking": 0 },
    "bold": { "font": "semibold", "size": 10.5, "leading": 15.75, "align": "left", "tracking": 0 },
    "quote": { "font": "regular", "size": 10.5, "leading": 15.75, "align": "left", "tracking": 0 },
    "footer": { "font": "regular", "size": 8.25, "leading": 10, "align": "left", "tracking": 0, "color": "ink_secondary" }
  },
  "rules": { "width": 0.75, "color": "rule", "under_title": true, "between_parts": true, "above_footer": true },
  "spacing": { "paragraph_gap": 7, "part_gap_above_rule": 12, "rule_to_heading": 10, "after_block": 2, "footer_rule_gap": 6 }
}
```

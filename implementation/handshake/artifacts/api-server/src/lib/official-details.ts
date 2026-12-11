import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { DeliveryError } from "./handoff-auth";
import { canonDir, parsePresentation } from "./agreement-canon";

/**
 * PUBLISHER OFFICIAL DETAILS — the 512 Handshake half (operator ruling 2026-12-10, BUILD OUT chat).
 *
 * Declared once at account level in VEX PRIME and carried in the signed bind launch as the claim
 * `official_details`, beside the seven sections' answers, never inside them. The shape is the contract
 * PRIME builds and signs (vex-prime PR #178, artifacts/api-server/src/vex/official-details.ts), key for
 * key; neither side moves it:
 *   { legal_entity_name, jurisdiction, registration_number, tax_number, business_licence_number,
 *     serial_titles: [{ title, issn }] }
 * Every text field is the publisher's own declaration or null (honestly not stated). Structure only is
 * checked here; the values are kept verbatim. The kernel, its record, the gate and the 512-Receipt are
 * untouched: the block is filed with the bound snapshot, carried in the agreement JSON as
 * x_512_handshake.official_details, and printed on a page appended after the canon-rendered pages. The
 * canon folder is not touched; this page's few fixed words live here (operator ruling 2026-12-10).
 */
export type SerialTitle = { title: string; issn: string };
export type OfficialDetails = {
  legal_entity_name: string | null;
  jurisdiction: string | null;
  registration_number: string | null;
  tax_number: string | null;
  business_licence_number: string | null;
  serial_titles: SerialTitle[];
};
/** The block's field order: the contract with the PRIME half. */
export const OFFICIAL_DETAILS_FIELDS = ["legal_entity_name", "jurisdiction", "registration_number", "tax_number",
  "business_licence_number", "serial_titles"] as const;
/** ISSN shape: eight characters, ####-####, the check character a digit or X. Shape only, no registry. */
export const ISSN_SHAPE = /^\d{4}-\d{3}[\dX]$/;
const MAX_TEXT = 420, MAX_TITLES = 100; // at least PRIME's own limits (300 characters, 50 titles)

const refuse = (reason: string): never => {
  throw new DeliveryError(422, `Official details refused: ${reason}. Nothing was filed.`, "HANDSHAKE_OFFICIAL_DETAILS_INVALID");
};
const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
function text(value: unknown, where: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return refuse(`${where} must be text, or null if not stated`);
  if (!value.trim()) return refuse(`${where} is blank; send null if it is not stated`);
  if (value.length > MAX_TEXT) return refuse(`${where} is longer than ${MAX_TEXT} characters`);
  return value; // the publisher's words, never trimmed or rewritten
}

/** The block with every field named (unstated = null, no titles = []), or undefined when the launch carries none. */
export function validateOfficialDetails(raw: unknown): OfficialDetails | undefined {
  if (raw === undefined) return undefined;
  if (!isPlainObject(raw)) return refuse("official_details must be an object of named fields");
  const unknown = Object.keys(raw).filter(k => !(OFFICIAL_DETAILS_FIELDS as readonly string[]).includes(k));
  if (unknown.length) return refuse(`unknown field${unknown.length > 1 ? "s" : ""} ${unknown.join(", ")}; the fields are ${OFFICIAL_DETAILS_FIELDS.join(", ")}`);
  const titles = raw.serial_titles;
  let serial_titles: SerialTitle[] = [];
  if (titles !== undefined && titles !== null) {
    if (!Array.isArray(titles)) return refuse("serial_titles must be a list of title and ISSN pairs");
    if (titles.length > MAX_TITLES) return refuse(`serial_titles holds more than ${MAX_TITLES} titles`);
    serial_titles = titles.map((pair, i) => {
      const where = `serial_titles item ${i + 1}`;
      if (!isPlainObject(pair) || Object.keys(pair).length !== 2 || !("title" in pair) || !("issn" in pair))
        return refuse(`${where} must be a pair of exactly title and issn`);
      const title = text(pair.title, `${where} title`);
      if (title === null) return refuse(`${where} has no title`);
      if (typeof pair.issn !== "string" || !ISSN_SHAPE.test(pair.issn))
        return refuse(`${where} ISSN ${JSON.stringify(pair.issn)} is not in the shape ####-####, with the last character a digit or X`);
      return { title, issn: pair.issn };
    });
  }
  return {
    legal_entity_name: text(raw.legal_entity_name, "legal_entity_name"),
    jurisdiction: text(raw.jurisdiction, "jurisdiction"),
    registration_number: text(raw.registration_number, "registration_number"),
    tax_number: text(raw.tax_number, "tax_number"),
    business_licence_number: text(raw.business_licence_number, "business_licence_number"),
    serial_titles,
  };
}

/** The appended page's fixed words (operator ruling 2026-12-10: held here, not in the canon folder). */
export const OFFICIAL_DETAILS_PAGE = Object.freeze({
  heading: "Official details — as bound",
  lead: "The maker's official details, as declared to VEX PRIME and carried in the signed bind launch:",
  labels: Object.freeze({
    legal_entity_name: "Legal name", jurisdiction: "Registered in",
    registration_number: "Company or incorporation number", tax_number: "Tax number",
    business_licence_number: "Business licence number", serial_titles: "Serial title, with its ISSN",
  }),
  declined: "Not stated.",
  serial_title: "{title} — ISSN {issn}",
  bound_with: "Bound with the declaration whose fingerprint is {declaration_hash}.",
  footer: "Official details — as bound · {declaration_short} · Appended page",
});

/** The page's lines, in the contract's field order; one line per serial title. */
export function officialDetailsLines(od: OfficialDetails): string[] {
  const w = OFFICIAL_DETAILS_PAGE, line = (k: keyof typeof w.labels, v: string | null) => `${w.labels[k]}: ${v ?? w.declined}`;
  return [
    line("legal_entity_name", od.legal_entity_name), line("jurisdiction", od.jurisdiction),
    line("registration_number", od.registration_number), line("tax_number", od.tax_number),
    line("business_licence_number", od.business_licence_number),
    ...(od.serial_titles.length
      ? od.serial_titles.map(t => line("serial_titles", w.serial_title.replace("{title}", t.title).replace("{issn}", t.issn)))
      : [line("serial_titles", null)]),
  ];
}

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const color = (hex: string) => rgb(parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255);

/** Appends one "Official details — as bound" page after the agreement's pages. */
export function appendOfficialDetailsPage(agreementPdf: Uint8Array, od: OfficialDetails, declarationHash: string, dir = canonDir()) {
  const w = OFFICIAL_DETAILS_PAGE;
  return appendAsBoundPage(agreementPdf, {
    heading: w.heading, subject: "Official details",
    groups: [[w.lead], officialDetailsLines(od), [w.bound_with.replace("{declaration_hash}", declarationHash)]],
    footer: w.footer.replace("{declaration_short}", declarationHash.slice(0, 16)),
  }, dir);
}

/**
 * An "as bound" page appended after the agreement's pages: a letterspaced heading over a hairline, then
 * groups of lines with a paragraph gap between groups, and its own footer strip. The existing pages'
 * content is not redrawn or renumbered; the page wears the agreement's own dress (PRESENTATION.md,
 * read, never changed). Deterministic: no clock (the document's own dates are kept), fonts embedded.
 */
export type AsBoundPage = { heading: string; subject: string; groups: string[][]; footer: string };
export async function appendAsBoundPage(agreementPdf: Uint8Array, content: AsBoundPage, dir = canonDir()) {
  const dress = parsePresentation(await readFile(`${dir}/PRESENTATION.md`, "utf8"));
  const pdf = await PDFDocument.load(agreementPdf, { updateMetadata: false });
  pdf.registerFontkit(fontkit);
  const fontBytes = await Promise.all((["regular", "semibold"] as const).map(async key => {
    const bytes = await readFile(`${dir}/${dress.fonts[key].file}`);
    if (sha256(bytes) !== dress.fonts[key].sha256) throw new Error(`AGREEMENT_FONT_PIN_MISMATCH: ${dress.fonts[key].file}`);
    return bytes;
  }));
  const fonts = { regular: await pdf.embedFont(fontBytes[0], { subset: true }), semibold: await pdf.embedFont(fontBytes[1], { subset: true }) };
  const w = content, footer = content.footer;
  const body = content.groups.flat();
  const opensGroup = new Set(content.groups.slice(1).map((_, g) => content.groups.slice(0, g + 1).flat().length));
  const supported = new Set([...fonts.regular.getCharacterSet()].filter(c => fonts.semibold.getCharacterSet().includes(c)));
  for (const char of [w.heading, ...body, footer].join(""))
    if (!supported.has(char.codePointAt(0)!))
      throw new DeliveryError(422, `${content.subject} contain a character the agreement's typeface cannot print (U+${char.codePointAt(0)!.toString(16).toUpperCase()}); nothing is substituted.`, "AGREEMENT_FONT_UNSUPPORTED");
  const { width: W, height: H, margin_x: X, margin_top: TOP, footer_baseline: FOOT } = dress.page;
  const measure = W - 2 * X, ink = color(dress.colors.ink);
  const hs = dress.styles.heading, bs = dress.styles.body, fs = dress.styles.footer;
  const wrap = (t: string, font: typeof fonts.regular, size: number) => {
    const lines: string[] = []; let seg = "";
    for (const ch of t) {
      if (font.widthOfTextAtSize(seg + ch, size) > measure) {
        const cut = seg.lastIndexOf(" ");
        if (cut > 0) { lines.push(seg.slice(0, cut + 1)); seg = seg.slice(cut + 1); } else { lines.push(seg); seg = ""; }
      }
      seg += ch;
    }
    lines.push(seg); return lines;
  };
  const floor = FOOT + fs.size + dress.spacing.footer_rule_gap * 2 + bs.leading;
  const pages: ReturnType<typeof pdf.addPage>[] = [];
  const newPage = () => {
    const p = pdf.addPage([W, H]);
    p.drawRectangle({ x: 0, y: 0, width: W, height: H, color: color(dress.colors.ground) });
    pages.push(p); return p;
  };
  let page = newPage(), y = H - TOP;
  let x = X; // heading: letterspaced capitals in the agreement's heading style
  for (const ch of w.heading.toUpperCase()) {
    page.drawText(ch, { x, y, size: hs.size, font: fonts[hs.font], color: ink });
    x += fonts[hs.font].widthOfTextAtSize(ch, hs.size) + hs.tracking * hs.size;
  }
  y -= hs.leading;
  page.drawLine({ start: { x: X, y: y + hs.leading / 2 }, end: { x: W - X, y: y + hs.leading / 2 }, thickness: dress.rules.width, color: color(dress.colors.rule) });
  y -= dress.spacing.rule_to_heading;
  body.forEach((t, i) => {
    if (opensGroup.has(i)) y -= dress.spacing.paragraph_gap;
    for (const l of wrap(t, fonts[bs.font], bs.size)) {
      if (y < floor) { page = newPage(); y = H - TOP; }
      page.drawText(l, { x: X, y, size: bs.size, font: fonts[bs.font], color: ink }); y -= bs.leading;
    }
  });
  for (const p of pages) {
    p.drawLine({ start: { x: X, y: FOOT + fs.size + dress.spacing.footer_rule_gap }, end: { x: W - X, y: FOOT + fs.size + dress.spacing.footer_rule_gap },
      thickness: dress.rules.width, color: color(dress.colors.rule) });
    p.drawText(footer, { x: X, y: FOOT, size: fs.size, font: fonts[fs.font], color: color(dress.colors.ink_secondary) });
  }
  return Buffer.from(await pdf.save());
}

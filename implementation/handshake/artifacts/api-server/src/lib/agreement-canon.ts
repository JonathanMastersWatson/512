import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { BindRecord, BindField } from "@workspace/kernel-512";

/**
 * The 512 Agreement, rendered from its canon home (implementation/handshake/agreement-template/).
 *
 * Every fixed word comes from CANON.md; the field → section map from FIELD-MAP.json; the version
 * and its approval state from the registry block in VERSIONS.md. This module holds no template
 * wording of its own. Rendering is fixed slot substitution: no model, no network, no clock, no
 * inference, no paraphrase. Publisher values are inserted verbatim; the only dates printed are the
 * record's own; PDF metadata dates are fixed to bound_at.
 */
export type CanonContext = {
  channel_name?: string;
  account_name?: string;
  consent: { consent_text: string; consented_by: string; consented_at: string };
  // Unknown witnessing never defaults to unwitnessed.
  witnessing: "unwitnessed" | "witnessed";
  witness?: { witness_name: string; cvs_receipt_reference: string };
};
export type CanonRenderInput = { record: BindRecord; termsText: string; context: CanonContext };
export type CanonStyle = "title" | "heading" | "body" | "bold" | "quote";
export type CanonBlock = { slot: string; text: string; style: CanonStyle; gap: boolean; fieldIds?: string[] };
export class AgreementCanonError extends Error {
  constructor(public code: string, message: string) { super(`${code}: ${message}`); }
}
const fail = (code: string, message: string): never => { throw new AgreementCanonError(code, message); };
const sha256 = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export type FieldMap = {
  format: string;
  grammar: {
    canon_title_line: string; section_heading: string;
    frame: Record<"header" | "parties" | "binding" | "terms_exact" | "receipt", string>;
    frame_order: string[]; unprinted_headings: string[];
    status_marker: string; status_branches: Record<"unwitnessed" | "witnessed", string>;
    footer_marker: string; attestation_slot: string;
    render: { declined: string; metric: string; identifier: string };
  };
  sections: Array<{ number: number; name: string; core: string[]; deep: string[];
    attestation?: { canon: string; id: string }; sentence?: string[] }>;
  metric_units: Record<string, string>;
  identifier_fields: string[];
  identifier_phrases: Record<"self_asserted" | "verifiable" | "verified", string>;
  never_in_sections: string[];
  receipt_order: string[];
  slots: Record<string, string>;
  declaration_hash_short_length: number;
};
export type RegistryEntry = {
  version: string; status: "OF RECORD" | "SUPERSEDED" | "PENDING REVIEW"; renderer: string;
  canon_sha256?: string; field_map_sha256?: string; presentation_sha256?: string;
  scope?: { bind_paths: string[]; reason?: string };
  decision: { by: string; date: string | null; text: string };
  legal_review: { state: string; required_before: string | null; reviewer: string | null; date: string | null; outcome: string | null };
  promotion?: Record<string, unknown>;
};

const bundled = import.meta.url.endsWith("/index.mjs");
/** The canon folder; in the bundled build, the build-generated, hash-verified copy beside index.mjs. */
export const canonDir = () => fileURLToPath(new URL(bundled ? "./agreement-template/" : "../../../../agreement-template/", import.meta.url));

/** The registry is the one JSON block in VERSIONS.md. */
export function parseRegistry(versionsMarkdown: string): RegistryEntry[] {
  const blocks = [...versionsMarkdown.matchAll(/^```json\n([\s\S]*?)\n```$/gm)];
  if (blocks.length !== 1) return fail("AGREEMENT_REGISTRY_INVALID", "VERSIONS.md must hold exactly one ```json registry block.");
  const entries = JSON.parse(blocks[0][1]) as RegistryEntry[];
  if (!Array.isArray(entries) || new Set(entries.map(e => e.version)).size !== entries.length)
    return fail("AGREEMENT_REGISTRY_INVALID", "Registry versions must be unique.");
  for (const e of entries) if (!["OF RECORD", "SUPERSEDED", "PENDING REVIEW"].includes(e.status))
    return fail("AGREEMENT_REGISTRY_INVALID", `Unknown status for ${e.version}.`);
  return entries;
}

// ---------- canon parsing ----------
type Line =
  | { kind: "bold"; text: string; gap: boolean }
  | { kind: "field"; label: string; slot: string; gap: boolean }
  | { kind: "value"; label: string | null; slot: string; gap: boolean }
  | { kind: "prose"; text: string; gap: boolean }
  | { kind: "attestation"; name: string; gap: boolean }
  | { kind: "status"; gap: boolean };
type CanonSection = { heading: string; lines: Line[] };
export type CanonModel = {
  sections: CanonSection[];
  status: { unwitnessed: string; witnessed: string };
  footer: string;
};
const SLOT = /⟦([^⟧]+)⟧/g;
/** A canon source line runs on into the next unless it ends a sentence, a slot or a bold span; a comma always runs on. */
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const heading = (map: FieldMap, s: { number: number; name: string }) =>
  map.grammar.section_heading.replace("{number}", String(s.number)).replace("{name}", s.name);
const continues = (line: string) => /,$/.test(line) || !/([.!?:"”]|⟧|\*\*)$/.test(line);

export function parseCanon(canon: string, map: FieldMap): CanonModel {
  const g = map.grammar, raw = canon.split("\n");
  if (raw[0] !== g.canon_title_line) fail("AGREEMENT_CANON_INVALID", "CANON.md title line differs from the field map's grammar.");
  const branchLine = new RegExp(`^- (${Object.values(g.status_branches).map(escape).join("|")}): "(.+)"$`);
  const [attPre, attPost] = g.attestation_slot.split("{name}");
  const attestationLine = new RegExp(`^⟦${escape(attPre)}(.+)${escape(attPost)}⟧$`);
  const sections: CanonSection[] = [];
  let status: CanonModel["status"] | null = null, footer: string | null = null;
  let current: CanonSection | null = null, pending = "", gap = false, mode: "status" | "footer" | null = null;
  const statusLines: Record<string, string> = {};
  const flush = () => {
    if (!pending) return;
    const text = pending; pending = "";
    if (!current) fail("AGREEMENT_CANON_INVALID", `Text outside a section: ${text}`);
    if (mode === "footer") { footer = text; mode = null; return; }
    if (text === g.status_marker) { mode = "status"; current!.lines.push({ kind: "status", gap }); gap = false; return; }
    if (text === g.footer_marker) { mode = "footer"; return; }
    const branch = branchLine.exec(text);
    if (mode === "status" && branch) { statusLines[branch[1]] = branch[2]; return; }
    mode = null;
    const gp = gap; gap = false;
    let m: RegExpExecArray | null;
    if ((m = /^\*\*(.+)\*\*$/.exec(text))) current!.lines.push({ kind: "bold", text: m[1], gap: gp });
    else if ((m = attestationLine.exec(text))) current!.lines.push({ kind: "attestation", name: m[1], gap: gp });
    else if ((m = /^(?:([^⟦]+?): )?⟦([^⟧]+)⟧$/.exec(text))) {
      const slot = m[2];
      if (m[1] && isField(slot, map)) current!.lines.push({ kind: "field", label: m[1], slot, gap: gp });
      else current!.lines.push({ kind: "value", label: m[1] ?? null, slot, gap: gp });
    } else current!.lines.push({ kind: "prose", text, gap: gp });
  };
  for (const line of raw.slice(1)) {
    if (line.startsWith("## ")) { flush(); current = { heading: line.slice(3), lines: [] }; sections.push(current); gap = false; continue; }
    if (line === "") { flush(); if (current?.lines.length) gap = true; continue; }
    pending = pending ? `${pending} ${line}` : line;
    if (!continues(line)) flush();
  }
  flush();
  const unwitnessed = statusLines[g.status_branches.unwitnessed], witnessed = statusLines[g.status_branches.witnessed];
  if (!unwitnessed || !witnessed) fail("AGREEMENT_CANON_INVALID", "Status branches missing.");
  status = { unwitnessed, witnessed };
  if (!footer) fail("AGREEMENT_CANON_INVALID", "Footer line missing.");
  const model = { sections, status, footer: footer! };
  validateCanon(model, map);
  return model;
}
const isField = (slot: string, map: FieldMap) =>
  map.sections.some(s => s.core.includes(slot) || s.deep.includes(slot) || s.sentence?.includes(slot));
const slotsIn = (text: string) => [...text.matchAll(SLOT)].map(m => m[1]);

/** The canon must carry the field map exactly: every mapped field once, in map order, nothing else. */
function validateCanon(model: CanonModel, map: FieldMap) {
  const known = (slot: string) => isField(slot, map) || slot in map.slots;
  const all = [...model.sections.flatMap(s => s.lines.flatMap(l =>
    l.kind === "prose" ? slotsIn(l.text) : l.kind === "field" || l.kind === "value" ? [l.slot] : [])),
    ...slotsIn(model.status.witnessed), ...slotsIn(model.footer)];
  for (const slot of all) if (!known(slot)) fail("AGREEMENT_CANON_SLOT_UNKNOWN", slot);
  const frame = map.grammar.frame as Record<string, string>;
  const expected = map.grammar.frame_order.flatMap(k => k === "sections" ? map.sections.map(s => heading(map, s)) : [frame[k]]);
  if (model.sections.map(s => s.heading).join("|") !== expected.join("|"))
    fail("AGREEMENT_CANON_INVALID", `Sections must be, in order: ${expected.join(", ")}.`);
  for (const s of map.sections) {
    const section = model.sections.find(x => x.heading === heading(map, s))!;
    const fields = section.lines.flatMap(l => l.kind === "field" ? [l.slot] : []);
    if (fields.join("|") !== [...s.core, ...s.deep].join("|"))
      fail("AGREEMENT_CANON_FIELD_ORDER", `Section ${s.number} must list ${[...s.core, ...s.deep].join(", ")}.`);
    const sentence = section.lines.flatMap(l => l.kind === "prose" ? slotsIn(l.text).filter(x => isField(x, map)) : []);
    if (sentence.join("|") !== (s.sentence ?? []).join("|"))
      fail("AGREEMENT_CANON_FIELD_ORDER", `Section ${s.number} sentence slots must be ${(s.sentence ?? []).join(", ")}.`);
    const att = section.lines.flatMap(l => l.kind === "attestation" ? [l.name] : []);
    if (att.join("|") !== (s.attestation ? [s.attestation.canon] : []).join("|"))
      fail("AGREEMENT_CANON_ATTESTATION", `Section ${s.number} attestation mismatch.`);
  }
  for (const slot of map.never_in_sections) if (all.includes(slot)) fail("AGREEMENT_CANON_SLOT_FORBIDDEN", slot);
  const receipt = model.sections.find(s => s.heading === map.grammar.frame.receipt)!.lines
    .flatMap(l => l.kind === "value" ? [l.slot] : []);
  if (receipt.join("|") !== map.receipt_order.join("|")) fail("AGREEMENT_CANON_RECEIPT_ORDER", receipt.join(", "));
}

/** Load the canon folder and the registry entry whose recorded hashes match it. */
export type Presentation = {
  format: string;
  page: { width: number; height: number; margin_x: number; margin_top: number; footer_baseline: number };
  colors: Record<"ground" | "ink" | "ink_secondary" | "rule", string>;
  fonts: Record<"regular" | "semibold", { file: string; sha256: string }>;
  styles: Record<"title" | "identity" | "heading" | "body" | "bold" | "quote" | "footer",
    { font: "regular" | "semibold"; size: number; leading: number; align: "left" | "center"; tracking: number; color?: "ink_secondary" }>;
  rules: { width: number; color: "rule"; under_title: boolean; between_parts: boolean; above_footer: boolean };
  spacing: { paragraph_gap: number; part_gap_above_rule: number; rule_to_heading: number; after_block: number; footer_rule_gap: number };
};
/** The dress is the one JSON block in PRESENTATION.md. */
export function parsePresentation(markdown: string): Presentation {
  const blocks = [...markdown.matchAll(/^```json\n([\s\S]*?)\n```$/gm)];
  if (blocks.length !== 1) return fail("AGREEMENT_PRESENTATION_INVALID", "PRESENTATION.md must hold exactly one ```json block.");
  const p = JSON.parse(blocks[0][1]) as Presentation;
  if (p.format !== "512-agreement-presentation/1") fail("AGREEMENT_PRESENTATION_INVALID", "Unknown presentation format.");
  return p;
}

/** Load the canon folder and the registry entry whose recorded hashes match it: words, map and dress. */
export async function loadCanon(version?: string, dir = canonDir()) {
  const [canon, mapBytes, versions, presentationBytes] = await Promise.all([
    readFile(`${dir}/CANON.md`), readFile(`${dir}/FIELD-MAP.json`), readFile(`${dir}/VERSIONS.md`, "utf8"),
    readFile(`${dir}/PRESENTATION.md`)]);
  const matches = (e: RegistryEntry) => e.canon_sha256 === sha256(canon) && e.field_map_sha256 === sha256(mapBytes)
    && e.presentation_sha256 === sha256(presentationBytes);
  const canonEntries = parseRegistry(versions).filter(e => e.renderer === "canon");
  // No version named: the one canon version the folder's files are registered as (no version literal in code).
  const entry = version === undefined
    ? (canonEntries.filter(matches).length === 1 ? canonEntries.find(matches)!
      : fail("AGREEMENT_CANON_DRIFT", "The canon folder matches no single registered version."))
    : canonEntries.find(e => e.version === version) ?? fail("AGREEMENT_TEMPLATE_UNKNOWN", `No canon version ${version} in VERSIONS.md.`);
  if (!matches(entry))
    fail("AGREEMENT_CANON_DRIFT", `CANON.md, FIELD-MAP.json or PRESENTATION.md differs from the hashes recorded for ${entry.version}; register a new version.`);
  const map = JSON.parse(mapBytes.toString("utf8")) as FieldMap;
  const presentation = parsePresentation(presentationBytes.toString("utf8"));
  return { entry, map, presentation, model: parseCanon(canon.toString("utf8"), map) };
}

// ---------- slot substitution ----------
function present(value: unknown, name: string): string {
  if (typeof value !== "string" || !value.trim()) return fail("AGREEMENT_INPUT_MISSING", name);
  return value; // presence only; never trim or rewrite publisher text
}
function fieldText(field: BindField | undefined, id: string, label: string, map: FieldMap): string {
  const r = map.grammar.render;
  if (!field || field.state === "declared_null") return `${label}: ${r.declined}`;
  if (field.state !== "declared_value") return fail("AGREEMENT_FIELD_STATE_INVALID", id);
  const value = field.value as Record<string, unknown> | string | null;
  if (map.metric_units[id]) {
    const v = value as { value?: unknown; as_of_date?: unknown } | null;
    if (!v || typeof v !== "object" || typeof v.value !== "number" || !Number.isFinite(v.value) || typeof v.as_of_date !== "string")
      return fail("AGREEMENT_METRIC_INVALID", id);
    return `${label}: ${r.metric.replace("{value}", String(v.value)).replace("{unit}", map.metric_units[id]).replace("{as_of}", v.as_of_date)}`;
  }
  if (map.identifier_fields.includes(id)) {
    const v = value as { identifier?: unknown; verification_class?: unknown; evidence_ref?: unknown } | null;
    if (!v || typeof v !== "object") return fail("AGREEMENT_IDENTIFIER_INVALID", id);
    const cls = v.verification_class as keyof FieldMap["identifier_phrases"];
    const phrase = map.identifier_phrases[cls] ?? fail("AGREEMENT_IDENTIFIER_INVALID", `${id}: verification class`);
    const suffix = phrase.includes("{evidence_ref}")
      ? phrase.replace("{evidence_ref}", typeof v.evidence_ref === "string" && v.evidence_ref.trim() ? v.evidence_ref
        : fail("AGREEMENT_IDENTIFIER_EVIDENCE_MISSING", `${id}: ${cls} needs an evidence reference.`))
      : phrase;
    // The pinned kernel deliberately does not retain sensitive identifier values. Never reconstruct one.
    if (typeof v.identifier !== "string" || !v.identifier)
      return fail("AGREEMENT_IDENTIFIER_VALUE_NOT_RETAINED", `${id}: the record holds no identifier value to print.`);
    return `${label}: ${r.identifier.replace("{identifier}", v.identifier).replace("{phrase}", suffix)}`;
  }
  if (typeof value !== "string") return fail("AGREEMENT_FIELD_VALUE_INVALID", id);
  return `${label}: ${value}`;
}

export async function planCanonAgreement(input: CanonRenderInput, requested?: string, dir = canonDir()) {
  const { map, model, presentation, entry } = await loadCanon(requested, dir);
  const version = entry.version;
  const { record, termsText, context } = input;
  if (!Number.isFinite(Date.parse(record.bound_at))) fail("AGREEMENT_BOUND_AT_INVALID", "bound_at");
  let statusLine: string;
  if (context.witnessing === "unwitnessed") statusLine = model.status.unwitnessed;
  else if (context.witnessing === "witnessed") {
    present(context.witness?.witness_name, "witness_name"); present(context.witness?.cvs_receipt_reference, "cvs_receipt_reference");
    statusLine = model.status.witnessed;
  } else return fail("AGREEMENT_WITNESSING_UNKNOWN", "Witnessing state must be recorded; it never defaults to unwitnessed.");
  const consent = context.consent ?? fail("AGREEMENT_CONSENT_EVIDENCE_MISSING", "Signed consent is required for section 7.");
  present(consent.consent_text, "consent_text"); present(consent.consented_by, "consented_by");
  if (consent.consented_at !== record.attestations.onboarding.consented_at)
    fail("AGREEMENT_CONSENT_EVIDENCE_MISMATCH", "consented_at differs from the bound attestation.");
  if (sha256(Buffer.from(termsText, "utf8")) !== record.attestations.onboarding.terms_hash)
    fail("AGREEMENT_TERMS_HASH_MISMATCH", "Exact terms do not match the record.");
  const fields = new Map(record.fields.map(f => [f.id, f]));
  if (fields.size !== record.fields.length) fail("AGREEMENT_DUPLICATE_FIELD", "Duplicate record field.");
  const fixed = record.attestations.fixed as Record<string, unknown>;
  const fallbacks: string[] = [];
  const plain = (id: string) => {
    const f = fields.get(id);
    if (!f || f.state === "declared_null") return map.grammar.render.declined;
    if (f.state === "declared_value" && typeof f.value === "string") return f.value;
    return fail("AGREEMENT_PROSE_SLOT_NOT_TEXT", id);
  };
  const name = (key: "channel_name" | "account_name", id: string) => {
    if (context[key] !== undefined) return present(context[key], key);
    fallbacks.push(`${key}: using ${id}`); // operator ruling: reported fallback, never silent
    return plain(id);
  };
  const channel = name("channel_name", "artifact_name"), account = name("account_name", "accountable_party");
  const receipt: Record<string, string> = {
    declaration_hash: record.record_hash, terms_hash: record.attestations.onboarding.terms_hash,
    bound_at: record.bound_at, worksheet_ref: record.worksheet_checksum, kernel_checksum: record.kernel_checksum,
    pinned_kernel_version: record.kernel_version,
  };
  const value = (slot: string): string => {
    const source = map.slots[slot];
    if (!source) return plain(slot);
    switch (source) {
      case "template": return version;
      case "receipt": return receipt[slot];
      case "context": return slot === "channel_name" ? channel : account;
      case "context.witness": return (context.witness as Record<string, string>)[slot];
      case "context.consent": return (consent as Record<string, string>)[slot];
      case "context.consent.consent_text": return consent.consent_text;
      case "terms_exact": return termsText;
      case "declaration_hash_short": return record.record_hash.slice(0, map.declaration_hash_short_length);
      default: return fail("AGREEMENT_CANON_SLOT_UNKNOWN", slot);
    }
  };
  const fill = (text: string) => text.replace(SLOT, (_, slot: string) => value(slot));
  const blocks: CanonBlock[] = [];
  for (const section of model.sections) {
    const mapped = map.sections.find(s => heading(map, s) === section.heading);
    const header = section.heading === map.grammar.frame.header;
    if (!map.grammar.unprinted_headings.some(k => (map.grammar.frame as Record<string, string>)[k] === section.heading)) blocks.push({ slot: `heading:${section.heading}`, text: section.heading, style: "heading", gap: true });
    section.lines.forEach((line, index) => {
      const slot = `${section.heading}#${index}`;
      switch (line.kind) {
        case "bold":
          blocks.push({ slot, text: line.text, style: header ? "title" : "bold", gap: line.gap }); break;
        case "status":
          blocks.push({ slot: "status", text: fill(statusLine), style: "body", gap: line.gap }); break;
        case "field":
          blocks.push({ slot: line.slot, fieldIds: [line.slot], text: fieldText(fields.get(line.slot), line.slot, line.label, map), style: "body", gap: line.gap });
          break;
        case "value": {
          const source = map.slots[line.slot];
          const quoted = source === "terms_exact" ? "terms_exact" : source === "context.consent.consent_text" ? "consent_text" : null;
          blocks.push({ slot: `${section.heading}/${quoted ?? line.slot}`, style: quoted ? "quote" : "body", gap: line.gap,
            text: line.label ? `${line.label}: ${value(line.slot)}` : value(line.slot) });
          break;
        }
        case "prose": {
          const ids = slotsIn(line.text).filter(s => mapped?.sentence?.includes(s));
          blocks.push({ slot: ids.length ? ids.join("+") : slot, ...(ids.length ? { fieldIds: ids } : {}), text: fill(line.text), style: "body", gap: line.gap });
          break;
        }
        case "attestation": {
          const id = mapped?.attestation?.id ?? fail("AGREEMENT_CANON_ATTESTATION", section.heading);
          const statement = fixed[id];
          if (typeof statement !== "string" || !statement) fail("AGREEMENT_ATTESTATION_MISSING", id);
          blocks.push({ slot: `attestation.${id}`, text: statement as string, style: "body", gap: line.gap }); break;
        }
      }
    });
  }
  return { version, blocks, fallbacks, channel, account, presentation, dir, termsHeading: map.grammar.frame.terms_exact, footer: (n: number, m: number) =>
    model.footer.replace(SLOT, (_, slot: string) => slot === "n" ? String(n) : slot === "m" ? String(m) : value(slot)) };
}

// ---------- PDF: the dress (PRESENTATION.md) ----------
const color = (hex: string) => rgb(parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255);
export async function renderCanonAgreementPdf(input: CanonRenderInput, version?: string, dirs: { canon?: string } = {}) {
  const plan = await planCanonAgreement(input, version, dirs.canon ?? canonDir());
  const dress = plan.presentation;
  const pdf = await PDFDocument.create({ updateMetadata: false }); // no render-clock dates
  pdf.registerFontkit(fontkit);
  const fontBytes = await Promise.all((["regular", "semibold"] as const).map(async key => {
    const bytes = await readFile(`${plan.dir}/${dress.fonts[key].file}`);
    if (sha256(bytes) !== dress.fonts[key].sha256)
      fail("AGREEMENT_FONT_PIN_MISMATCH", `${dress.fonts[key].file} differs from PRESENTATION.md; release a new template version.`);
    return bytes;
  }));
  const fonts = { regular: await pdf.embedFont(fontBytes[0], { subset: true }), semibold: await pdf.embedFont(fontBytes[1], { subset: true }) };
  pdf.setTitle(plan.blocks.find(b => b.style === "title")?.text ?? fail("AGREEMENT_CANON_INVALID", "title"));
  pdf.setCreator(`512 Agreement canon template ${plan.version}`);
  pdf.setProducer(`512 Handshake / pdf-lib / template ${plan.version}`);
  const bound = new Date(input.record.bound_at);
  pdf.setCreationDate(bound); pdf.setModificationDate(bound);
  const supported = new Set([...fonts.regular.getCharacterSet()].filter(c => fonts.semibold.getCharacterSet().includes(c)));
  const content = [...plan.blocks.map(b => b.text), plan.footer(9999, 9999)].join("\n");
  for (const char of content) if (!["\n", "\r"].includes(char) && !supported.has(char.codePointAt(0)!))
    fail("AGREEMENT_FONT_UNSUPPORTED", `Unsupported code point U+${char.codePointAt(0)!.toString(16)}; no substitution.`);
  const { width: W, height: H, margin_x: X, margin_top: TOP, footer_baseline: FOOT } = dress.page;
  const measure = W - 2 * X, ink = color(dress.colors.ink), rule = color(dress.colors.rule);
  type Style = Presentation["styles"][keyof Presentation["styles"]];
  const textWidth = (text: string, s: Style) =>
    fonts[s.font].widthOfTextAtSize(text, s.size) + s.tracking * s.size * Math.max(0, [...text].length - 1);
  const wrap = (text: string, s: Style) => {
    const lines: string[] = []; // visual wrapping only; the plan's text is never rewritten
    for (const line of text.split(/\r\n|\n|\r/)) {
      let segment = "";
      for (const char of line) {
        if (textWidth(segment + char, s) > measure) {
          const boundary = segment.lastIndexOf(" ");
          if (boundary > 0) { lines.push(segment.slice(0, boundary + 1)); segment = segment.slice(boundary + 1); }
          else { lines.push(segment); segment = ""; }
        }
        segment += char;
      }
      lines.push(segment);
    }
    return lines;
  };
  const draw = (page: ReturnType<typeof pdf.addPage>, line: string, x: number, y: number, s: Style) => {
    const c = s.color ? color(dress.colors[s.color]) : ink;
    if (!s.tracking) { page.drawText(line, { x, y, size: s.size, font: fonts[s.font], color: c }); return; }
    for (const char of line) { // letterspacing: each glyph placed at its measured advance plus the tracking
      page.drawText(char, { x, y, size: s.size, font: fonts[s.font], color: c });
      x += fonts[s.font].widthOfTextAtSize(char, s.size) + s.tracking * s.size;
    }
  };
  const hairline = (page: ReturnType<typeof pdf.addPage>, y: number) =>
    page.drawLine({ start: { x: X, y }, end: { x: W - X, y }, thickness: dress.rules.width, color: rule });
  const footerStyle = dress.styles.footer;
  const footerTop = FOOT + (wrap(plan.footer(9999, 9999), footerStyle).length - 1) * footerStyle.leading;
  const floor = footerTop + footerStyle.size + dress.spacing.footer_rule_gap * 2 + dress.styles.body.leading;
  const newPage = () => {
    const page = pdf.addPage([W, H]);
    page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: color(dress.colors.ground) }); // cream ground, edge to edge
    return page;
  };
  let page = newPage(), y = H - TOP;
  const firstHeading = plan.blocks.findIndex(b => b.style === "heading");
  plan.blocks.forEach((block, index) => {
    const header = index < firstHeading, s = block.style === "title" ? dress.styles.title
      : header ? dress.styles.identity : dress.styles[block.style];
    if (block.style === "heading") {
      if (y < floor + 3 * dress.styles.body.leading) { page = newPage(); y = H - TOP; }
      else if (dress.rules.between_parts) { y -= dress.spacing.part_gap_above_rule; hairline(page, y + s.size); }
      y -= dress.spacing.rule_to_heading;
    } else if (block.gap && y < H - TOP) y -= dress.spacing.paragraph_gap;
    for (const line of wrap(block.text, s)) {
      if (y < floor) { page = newPage(); y = H - TOP; }
      draw(page, line, s.align === "center" ? (W - textWidth(line, s)) / 2 : X, y, s);
      y -= s.leading;
    }
    y -= dress.spacing.after_block;
    if (block.style === "title" && dress.rules.under_title) { hairline(page, y + s.leading / 2); y -= dress.spacing.rule_to_heading; }
  });
  const pages = pdf.getPages();
  pages.forEach((p, index) => {
    if (dress.rules.above_footer) hairline(p, footerTop + footerStyle.size + dress.spacing.footer_rule_gap);
    for (const [i, line] of wrap(plan.footer(index + 1, pages.length), footerStyle).entries())
      draw(p, line, X, footerTop - i * footerStyle.leading, footerStyle);
  });
  // PDF text operators are not plaintext bytes: the exact UTF-8 terms are also embedded as a quotation.
  await pdf.attach(Buffer.from(input.termsText, "utf8"), "terms-exact.txt", {
    mimeType: "text/plain", description: plan.termsHeading, creationDate: bound, modificationDate: bound,
  });
  const bytes = Buffer.from(await pdf.save());
  return { bytes, sha256: sha256(bytes), template_version: plan.version, fallbacks: plan.fallbacks, plan };
}

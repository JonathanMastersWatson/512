import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { FIXED_ATTESTATIONS, type BindRecord, type BindField } from "@workspace/kernel-512";
import { AGREEMENT_SECTIONS, IDENTIFIER_IDS, METRIC_UNITS, RECEIPT_LABELS, TEMPLATE_VERSION } from "./agreement-template-fields";

export type AgreementContext = {
  channel_name?: string;
  account_name?: string;
  consent: { consent_text: string; consented_by: string; consented_at: string };
  // Unknown/witnessed states must never default to unwitnessed.
  witnessing: "unwitnessed" | "witnessed";
};
export type AgreementRenderInput = { record: BindRecord; termsText: string; context: AgreementContext };
export type TemplateBlock = { slot: string; text: string; heading?: boolean; fieldIds?: readonly string[] };
export class AgreementTemplateError extends Error {
  constructor(public code: string, message: string) { super(`${code}: ${message}`); }
}
const fail = (code: string, message: string): never => { throw new AgreementTemplateError(code, message); };
const sha256 = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");
function requiredText(value: unknown, name: string): string {
  if (typeof value !== "string" || !value.trim()) return fail("AGREEMENT_INPUT_MISSING", name);
  return value; // Check presence only; never trim or rewrite publisher text.
}
function identifierText(field: BindField, label: string): string {
  const value = field.value;
  if (!value || typeof value !== "object" || !("verification_class" in value))
    return fail("AGREEMENT_IDENTIFIER_INVALID", field.id);
  const evidence = value.evidence_ref;
  let suffix: string;
  switch (value.verification_class) {
    case "self_asserted": suffix = "self-asserted"; break;
    case "verifiable":
      suffix = `checkable at ${requiredText(evidence, `${field.id}.evidence_ref`)}`; break;
    case "verified":
      suffix = `verified against ${requiredText(evidence, `${field.id}.evidence_ref`)}`; break;
    default: return fail("AGREEMENT_IDENTIFIER_INVALID", field.id);
  }
  // Kernel intentionally does not retain sensitive identifier values. Never reconstruct one
  // or invent fixed legal wording for a shape the candidate specification does not cover.
  const identifier = value.identifier ?? fail("AGREEMENT_IDENTIFIER_VALUE_NOT_RETAINED", field.id);
  return `${label}: ${identifier} — ${suffix}.`;
}
export function formatTemplateField(field: BindField | undefined, id: string, label: string): string {
  if (!field || field.state === "declared_null") return `${label}: Not stated.`;
  if (field.state !== "declared_value") return fail("AGREEMENT_FIELD_STATE_INVALID", id);
  if (METRIC_UNITS[id]) {
    const value = field.value;
    if (!value || typeof value !== "object" || !("as_of_date" in value)
      || typeof value.value !== "number" || !Number.isFinite(value.value))
      return fail("AGREEMENT_METRIC_INVALID", id);
    return `${label}: ${value.value} ${METRIC_UNITS[id]} (as of ${value.as_of_date}).`;
  }
  if (IDENTIFIER_IDS.has(id)) return identifierText(field, label);
  if (typeof field.value !== "string") return fail("AGREEMENT_FIELD_VALUE_INVALID", id);
  return `${label}: ${field.value}`;
}

/** Pure slot substitution. No network, clock, model, bind, storage or history mutation. */
export function planAgreement(input: AgreementRenderInput) {
  const { record, context, termsText } = input;
  if (context.witnessing !== "unwitnessed")
    return fail("AGREEMENT_WITNESSED_TEMPLATE_UNAVAILABLE", "Template 0.3 has no approved witnessed branch.");
  if (!Number.isFinite(Date.parse(record.bound_at))) return fail("AGREEMENT_BOUND_AT_INVALID", "bound_at");
  const consent = context.consent;
  if (!consent) return fail("AGREEMENT_CONSENT_EVIDENCE_MISSING", "Preserved consent evidence is required.");
  requiredText(consent.consent_text, "consent_text");
  requiredText(consent.consented_by, "consented_by");
  if (consent.consented_at !== record.attestations.onboarding.consented_at)
    return fail("AGREEMENT_CONSENT_EVIDENCE_MISMATCH", "consented_at differs from the bound attestation.");
  if (sha256(Buffer.from(termsText, "utf8")) !== record.attestations.onboarding.terms_hash)
    return fail("AGREEMENT_TERMS_HASH_MISMATCH", "Exact terms do not match the record.");
  const fields = new Map(record.fields.map(f => [f.id, f]));
  if (fields.size !== record.fields.length) return fail("AGREEMENT_DUPLICATE_FIELD", "Duplicate record field.");
  const plain = (id: string) => {
    const f = fields.get(id);
    return f?.state === "declared_value" && typeof f.value === "string" ? f.value : "Not stated.";
  };
  const fallbacks: string[] = [];
  const name = (key: "channel_name" | "account_name", id: string) => {
    if (context[key] !== undefined) return requiredText(context[key], key);
    fallbacks.push(`${key}: using ${id}`);
    return plain(id);
  };
  const channel = name("channel_name", "artifact_name"), account = name("account_name", "accountable_party");
  const blocks: TemplateBlock[] = [
    { slot: "title", text: "512 AGREEMENT", heading: true },
    { slot: "artifact", text: plain("artifact_name") },
    { slot: "versions", text: `Template version ${TEMPLATE_VERSION} — Kernel version ${record.kernel_version}` },
    { slot: "status", text: "Unwitnessed declaration. Not a countersigned agreement." },
    { slot: "identity", text: `Channel: ${channel} · Account: ${account} · Declaration fingerprint: ${record.record_hash}` },
    { slot: "parties_heading", text: "THE PARTIES", heading: true },
    { slot: "parties", text: `This agreement is made by ${plain("accountable_party")} (${plain("entity.legal_type")}, ${plain("entity.jurisdiction")}) for ${plain("artifact_name")}. Counterparties: ${plain("terms.counterparty_class")}.` },
  ];
  // Walk the fixed map, not the record. Each mapped field owns exactly one section slot.
  for (const section of AGREEMENT_SECTIONS) {
    blocks.push({ slot: section.heading, text: section.heading, heading: true });
    for (const [id, label] of section.fields)
      blocks.push({ slot: id, fieldIds: [id], text: formatTemplateField(fields.get(id), id, label) });
    if (section.heading === "4 TERMS")
      blocks.push({ slot: "terms_location", fieldIds: ["terms.version", "terms.reference_uri"],
        text: `The terms: version ${plain("terms.version")}, held at ${plain("terms.reference_uri")}.` });
    if ("attestation" in section) {
      const fixed = FIXED_ATTESTATIONS.find(a => a.id === section.attestation)!;
      blocks.push({ slot: `attestation.${fixed.id}`, text: fixed.statement });
    }
  }
  blocks.push(
    { slot: "binding_heading", text: "7 BINDING", heading: true },
    { slot: "consent_text", text: consent.consent_text },
    { slot: "consented_by", text: `Consented by: ${consent.consented_by}` },
    { slot: "consented_at", text: `Consented at: ${consent.consented_at}` },
    { slot: "closing", text: "What is not stated here is not promised." },
    { slot: "terms_heading", text: "TERMS — EXACT TEXT", heading: true },
    { slot: "terms_exact", text: termsText },
    { slot: "receipt_heading", text: "RETURN RECEIPT", heading: true },
  );
  const receipt = {
    declaration_hash: record.record_hash, terms_hash: record.attestations.onboarding.terms_hash,
    bound_at: record.bound_at, worksheet_ref: record.worksheet_checksum, kernel_checksum: record.kernel_checksum,
    pinned_kernel_version: record.kernel_version,
  };
  for (const [key, label] of RECEIPT_LABELS)
    blocks.push({ slot: `receipt.${key}`, text: `${label}: ${receipt[key]}` });
  return { blocks, fallbacks, channel, account,
    footer: `${channel} · ${account} · ${record.record_hash.slice(0, 16)}` };
}

const bundled = import.meta.url.endsWith("/index.mjs");
const defaultAssets = fileURLToPath(new URL(bundled ? "./assets/" : "../../assets/", import.meta.url));
export async function renderAgreementPdf(input: AgreementRenderInput, assetsDir = defaultAssets) {
  const plan = planAgreement(input);
  // updateMetadata:false prevents implicit render-clock dates; all dates come from the record.
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.registerFontkit(fontkit);
  const regularBytes = await readFile(`${assetsDir}/agreement-font-regular.ttf`);
  const boldBytes = await readFile(`${assetsDir}/agreement-font-bold.ttf`);
  if (sha256(regularBytes) !== "8f2c103bfa3fd5de71f1b92b18f21906b5a26871fb7e19a9a4c9af539c3cc7ab"
    || sha256(boldBytes) !== "847b33e13925f19ff87e4d934d6b3cf7cac35ce16424f6f670e40c2f377cf2df")
    fail("AGREEMENT_FONT_PIN_MISMATCH", "Template 0.3 font bytes changed; release a new template version.");
  const regular = await pdf.embedFont(regularBytes, { subset: true });
  const bold = await pdf.embedFont(boldBytes, { subset: true });
  pdf.setTitle("512 AGREEMENT");
  pdf.setCreator(`512 Agreement fixed template ${TEMPLATE_VERSION}`);
  pdf.setProducer(`512 Handshake / pdf-lib / template ${TEMPLATE_VERSION}`);
  const bound = new Date(input.record.bound_at);
  pdf.setCreationDate(bound); pdf.setModificationDate(bound);
  const supported = new Set(regular.getCharacterSet());
  const content = [...plan.blocks.map(b => b.text), plan.footer].join("\n");
  for (const char of content) if (!["\n", "\r"].includes(char) && !supported.has(char.codePointAt(0)!))
    fail("AGREEMENT_FONT_UNSUPPORTED", `Unsupported code point U+${char.codePointAt(0)!.toString(16)}; no substitution.`);
  const lineHeight = 14, bodySize = 10, width = 507;
  const wrap = (text: string, font = regular, size = bodySize) => {
    const lines: string[] = [];
    // This is visual pagination only: publisher text in the plan is not rewritten.
    for (const line of text.split(/\r\n|\n|\r/)) {
      let segment = "";
      for (const char of line) {
        if (font.widthOfTextAtSize(segment + char, size) > width) {
          // Prefer a word boundary without removing its whitespace from the quoted text.
          const boundary = segment.lastIndexOf(" ");
          if (boundary > 0) {
            lines.push(segment.slice(0, boundary + 1));
            segment = segment.slice(boundary + 1);
          } else { lines.push(segment); segment = ""; }
        }
        segment += char;
      }
      lines.push(segment);
    }
    return lines;
  };
  const footerLines = wrap(`${plan.footer} · page 9999 of 9999`, regular, 8);
  const footerTop = 30 + (footerLines.length - 1) * 10;
  let page = pdf.addPage([595.28, 841.89]), y = 795;
  const newPage = () => { page = pdf.addPage([595.28, 841.89]); y = 795; };
  for (const block of plan.blocks) {
    const size = block.slot === "title" ? 19 : block.heading ? 12 : bodySize;
    const font = block.heading ? bold : regular;
    const lines = wrap(block.text, font, size);
    if (block.heading && y < 100) newPage();
    if (block.heading) y -= 7;
    for (const line of lines) {
      if (y < footerTop + 30) newPage();
      page.drawText(line, { x: 44, y, size, font, color: rgb(0.08, 0.12, 0.12) });
      y -= block.heading ? 19 : lineHeight;
    }
    y -= 6;
  }
  const pages = pdf.getPages();
  pages.forEach((p, index) => {
    for (const [i, line] of wrap(`${plan.footer} · page ${index + 1} of ${pages.length}`, regular, 8).entries())
      p.drawText(line, { x: 44, y: footerTop - i * 10, font: regular, size: 8 });
  });
  // PDF text operators are not plaintext bytes. Retain exact UTF-8 terms as an embedded quotation too.
  await pdf.attach(Buffer.from(input.termsText, "utf8"), "terms-exact.txt", {
    mimeType: "text/plain", description: "TERMS — EXACT TEXT",
    creationDate: bound, modificationDate: bound,
  });
  const bytes = Buffer.from(await pdf.save());
  return { bytes, sha256: sha256(bytes), template_version: TEMPLATE_VERSION,
    fallbacks: plan.fallbacks, plan };
}

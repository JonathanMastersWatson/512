import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { growDraft, bindingIssues, reviewSentences, sweepIds, type Draft, type BoundDeclaration } from "./declaration";
import { fieldById } from "./field-menu";
import { hashText } from "./terms";
import { verifyDeclaration } from "./binding";

export const PRIME_PIN = "c4ca5e7f02efa782f28ff3baf6c83aae2dfa91efe7039ea5ea15b8932a7e8c4d";
export const PRIME_ID = "urn:cko:core:5.1.0";
export const PRIME_VERSION = "5.1.0";
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);

export async function primeValidator(schemaText: string) {
  const actual = await hashText(schemaText);
  if (actual !== PRIME_PIN) throw new Error(`STOP — Schema PRIME hash mismatch. Expected ${PRIME_PIN}; computed ${actual}.`);
  const schema = JSON.parse(schemaText);
  if (schema.$id !== PRIME_ID || !ajv.validateSchema(schema)) throw new Error("STOP — authoritative Schema PRIME is invalid or has the wrong identity.");
  return ajv.getSchema(PRIME_ID) ?? ajv.compile(schema);
}

export type ExportInput = { draft: Draft; bound?: BoundDeclaration; history: BoundDeclaration[]; preset?: number };
export async function createAgreementExports(input: ExportInput, schemaText: string) {
  const validate = await primeValidator(schemaText);
  const { bound, history } = input;
  if (bound) {
    const verification = await verifyDeclaration(bound, history);
    if (!verification.ok) throw new Error(`Cannot export an agreement whose record does not verify: ${verification.errors.join("; ")}`);
  }
  const d = bound ? growDraft(bound) : input.draft;
  const outcome = bound ? "BOUND" : "UNBOUND / FAILED";
  const issues = bound ? [] : bindingIssues(d);
  if (!bound && !issues.length) issues.push("Not bound: the operator has not completed Bind.");
  const omitted = bound ? bound.sweepIds : sweepIds(d);
  const title = `512 HANDSHAKE — ${outcome}`;
  const text = [
    title, `Offering: ${d.answers.artifact_name?.value || "Not stated"}`,
    `Declaration version: ${bound?.version ?? d.version}`,
    ...(input.preset ? [`Synthetic demo — Preset ${input.preset}. Not an offer by a real party.`] : []),
    "Local declaration only. Unwitnessed; not a countersigned agreement.",
    "", "ANSWERS AS WRITTEN", ...reviewSentences(d).map(s => s.text),
    "", bound ? "DECLINED AT BIND" : "OPTIONAL DETAILS — declined by default in this unbound draft",
    ...omitted.map(id => fieldById(id).label),
    "", "TERMS TEXT", d.terms.text || "Existing terms referenced above; text was not retained.",
    "", "OUTCOME",
    ...(bound ? [
      "BOUND — local kernel validation and checks passed.",
      `Record hash: ${bound.record.record_hash}`,
      `Kernel version: ${bound.record.kernel_version}`,
      `Kernel checksum: ${bound.record.kernel_checksum}`,
      `Terms hash: ${d.answers["terms.hash"]?.value}`,
      "Retrievability is an operator attestation, not an independent hosting verification.",
    ] : ["UNBOUND / FAILED — this is not a valid bound agreement.", ...issues.map(i => `FAILED: ${i}`)]),
    "", "What is not stated here is not promised.", "",
  ].join("\n");
  const contentHash = await hashText(text);
  // Exact generated UTF-8 source is also the normalized text; no inferred claims or model extraction.
  const paragraphs = text.trimEnd().split("\n\n");
  let offset = 0;
  const passages = paragraphs.map((paragraph, order) => {
    const start = offset;
    offset += [...paragraph].length + 2;
    return { id: `psg_${order}`, section_id: "sec_agreement", order, passage_type: "prose",
      text: paragraph, char_start: start, char_end: start + [...paragraph].length };
  });
  const machine = {
    id: `doc_${contentHash}`, schema_version: PRIME_VERSION, schema_hash: `sha256:${PRIME_PIN}`,
    title, created_at: new Date().toISOString(), status: "active",
    source: { type: "api", origin: "512 Handshake deterministic local agreement export", media_type: "text/plain" },
    content_hash: `sha256:${contentHash}`, normalized_hash: `sha256:${contentHash}`,
    byte_size: new TextEncoder().encode(text).byteLength,
    sections: [{ id: "sec_agreement", order: 0, heading: title, char_start: 0, char_end: [...text].length, char_count: [...text].length }],
    passages,
    model_card: [{
      pass_id: "deterministic_verifier", role: "verifier",
      model_id: "deterministic/512-handshake-export-v1", provider: "512 Handshake — no AI model invoked",
      schema_version_bound: PRIME_VERSION, inputs: [{ hash: `sha256:${contentHash}` }],
      eval_status: "passed", x_execution_kind: "deterministic_schema_and_record_validation",
    }],
    x_512_handshake: {
      outcome, bound: !!bound, failed_constraints: issues, preset: input.preset ?? null,
      human_document: text, kernel_record: bound?.record ?? null,
      canonical_payload: bound?.payload ?? null, kernel_checks: bound?.checks ?? null,
      schema_source: "https://github.com/schema-prime/core/blob/main/core.v5.json",
      witnessing: "Unwitnessed — local record only",
      synthetic_demo: !!input.preset,
    },
  };
  if (!validate(machine)) throw new Error(`Schema PRIME validation failed: ${ajv.errorsText(validate.errors)}`);
  // Gate conditions outside JSON Schema: exact spans, references, order, and computed source hashes.
  const chars = [...text];
  for (const [i, p] of passages.entries()) {
    if (p.order !== i || p.section_id !== machine.sections[0].id || chars.slice(p.char_start, p.char_end).join("") !== p.text)
      throw new Error("Schema PRIME span/reference gate failed.");
  }
  const stem = `512-${input.preset ? `preset-${input.preset}` : "agreement"}-v${bound?.version ?? d.version}-${bound ? "bound" : "unbound"}`;
  return { human: text, machine, humanFilename: `${stem}-human.txt`, machineFilename: `${stem}-machine.json` };
}

export function downloadExport(filename: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

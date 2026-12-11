import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import {
  canonicalJson, validateBindRecord, verifyBindRecordHash, verifyKernelIntegrity,
  runKernelChecks, type BindRecord,
} from "@workspace/kernel-512";
import { validateOfficialDetails, type OfficialDetails } from "./official-details";
import { validateCapacities, type BoundCapacity } from "./standing-capacities";
import { digest, receiptSchema, DeliveryError, type Receipt } from "./handoff-auth";

const PRIME_PIN = "c4ca5e7f02efa782f28ff3baf6c83aae2dfa91efe7039ea5ea15b8932a7e8c4d";
export type Snapshot = { record: BindRecord; history: BindRecord[]; terms: { door: "generated" | "existing"; text: string };
  official_details?: OfficialDetails; capacities?: BoundCapacity[] };
export function receiptOf(record: BindRecord): Receipt {
  return receiptSchema.parse({
    declaration_hash: record.record_hash, terms_hash: record.attestations.onboarding.terms_hash,
    bound_at: record.bound_at, worksheet_ref: record.worksheet_checksum,
    kernel_checksum: record.kernel_checksum, pinned_kernel_version: record.kernel_version,
  });
}
// HTTPS only, fixed public IPv4 lookup, no redirects, limited bytes/time.
// Do not let an arbitrary terms URL turn this service into an internal-network proxy.
export async function retrieveTerms(uri: string): Promise<string> {
  const target = new URL(uri);
  if (target.protocol !== "https:" || target.username || target.password || target.port && target.port !== "443")
    throw new Error("Unsafe terms address.");
  const addresses = await lookup(target.hostname, { family: 4, all: true });
  if (!addresses.length || addresses.some(({ address }) => {
    const [a,b] = address.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31
      || a === 192 && (b === 168 || b === 0 || b === 2) || a === 100 && b >= 64 && b <= 127
      || a === 198 && (b === 18 || b === 19 || b === 51) || a === 203 && b === 0 || a >= 224;
  })) throw new Error("Non-public terms address.");
  const bytes = await new Promise<Buffer>((resolve, reject) => {
    const req = httpsRequest(target, {
      method: "GET", headers: { Accept: "text/plain", "Accept-Encoding": "identity" },
      lookup: (_hostname, _options, callback) => callback(null, addresses[0].address, 4),
    }, response => {
      if (response.statusCode !== 200 || response.headers["content-encoding"] && response.headers["content-encoding"] !== "identity") {
        response.resume(); reject(new Error("Terms retrieval refused.")); return;
      }
      const chunks: Buffer[] = []; let length = 0;
      response.on("data", (b: Buffer) => {
        length += b.length;
        if (length > 200000) req.destroy(new Error("Terms too large."));
        else chunks.push(b);
      });
      response.on("end", () => resolve(Buffer.concat(chunks)));
      response.on("error", reject);
    });
    req.setTimeout(10000, () => req.destroy(new Error("Terms retrieval timeout.")));
    req.on("error", reject); req.end();
  });
  // Preserve a UTF-8 BOM; hashes are over original bytes, not a normalized text.
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
}
export async function validateSnapshot(s: Snapshot) {
  const integrity = await verifyKernelIntegrity();
  if (!integrity.ok) throw new DeliveryError(503, "The 512 service's kernel copy failed its integrity check; no documents generated.", "HANDSHAKE_KERNEL_INTEGRITY");
  if (!(await validateBindRecord(s.record)).ok || !await verifyBindRecordHash(s.record))
    throw new DeliveryError(422, "Bound record validation failed.");
  receiptOf(s.record);
  const now = Date.now(), bound = Date.parse(s.record.bound_at);
  if (!Number.isFinite(bound) || bound > now + 30000 || now - bound >= 86400000)
    throw new DeliveryError(422, "Bind is outside the 24-hour delivery window.");
  let cursor = s.record;
  const seen = new Set<string>();
  while (cursor.prior_record_hash) {
    if (seen.has(cursor.record_hash)) throw new DeliveryError(422, "Cyclic record history.");
    seen.add(cursor.record_hash);
    const prior = s.history.find(r => r.record_hash === cursor.prior_record_hash);
    if (!prior || !(await validateBindRecord(prior)).ok || !await verifyBindRecordHash(prior))
      throw new DeliveryError(422, "Previous bound record is unavailable or invalid.");
    cursor = prior;
  }
  if (canonicalJson(s.record.attestations.onboarding.consent) !== "true")
    throw new DeliveryError(422, "Explicit bound consent is missing.");
  const exit = s.record.fields.find(f => f.id === "exit_notice");
  const prior = s.history.find(r => r.record_hash === s.record.prior_record_hash);
  const checks = await runKernelChecks(s.record, {
    prior_record_hash: s.record.prior_record_hash, published_terms_hash: null,
    terms_changed: !!prior && prior.terms_references[0]?.hash !== s.record.terms_references[0]?.hash,
    worksheet_changed: !!prior, prior_record_withdrawn: false,
    withdrawal_path_operative: exit?.state === "declared_value",
    onboarding_was_non_coercive: s.record.attestations.onboarding.consent,
    record_hash_valid: true, receipt_chain_valid: true, failure_events: [],
    withdrawal_evidence_refs: ["declarant:bound-exit-attestation"],
    chain_evidence_refs: [s.record.prior_record_hash ?? "genesis"],
  }, { event_name: "return-completion", ran_at: s.record.bound_at });
  if (!checks.attestation || !checks.check_receipt) throw new DeliveryError(422, "Kernel checks refused completion.");
}
const bundled = import.meta.url.endsWith("/index.mjs");
const defaultAssets = fileURLToPath(new URL(bundled ? "./assets/" : "../../assets/", import.meta.url));
export async function generateDocuments(s: Snapshot, assetsDir = defaultAssets,
  termsLoader = retrieveTerms) {
  await validateSnapshot(s);
  const receipt = receiptOf(s.record);
  // Exact UTF-8 round-trip is required: never normalize BOM, whitespace or line endings.
  let terms = s.terms.text;
  if (s.terms.door === "existing" && (!terms || digest(Buffer.from(terms, "utf8")) !== receipt.terms_hash)) {
    try { terms = await termsLoader(s.record.terms_references[0]?.uri ?? ""); }
    catch { throw new DeliveryError(422, "BLOCKED — Door 2 terms unavailable or hash verification failed."); }
  }
  if (!terms || digest(Buffer.from(terms, "utf8")) !== receipt.terms_hash)
    throw new DeliveryError(422, s.terms.door === "existing"
      ? "BLOCKED — Door 2 terms unavailable or hash verification failed."
      : "BLOCKED — generated terms unavailable or hash verification failed.");
  const official = s.official_details === undefined ? undefined : validateOfficialDetails(s.official_details);
  const capacities = s.capacities === undefined ? undefined : validateCapacities(s.capacities.map(c => c.id));
  const answers = s.record.fields.map(f => {
    const label = f.id.replace(/[._]/g, " ");
    return `${label} [${f.id}]: ${f.state === "declared_null" ? "Decline to answer" : typeof f.value === "string" ? f.value : canonicalJson(f.value)}`;
  });
  const text = [
    "512 HANDSHAKE — BOUND AGREEMENT", "Unwitnessed declaration. Not a countersigned agreement.",
    "", "BOUND ANSWERS", ...answers, "", "TERMS — EXACT TEXT", terms,
    "", "RETURN RECEIPT", ...Object.entries(receipt).map(([k, v]) => `${k}: ${v}`),
    "", "What is not stated here is not promised.", "",
  ].join("\n");
  const contentHash = digest(text);
  const machine = {
    id: `doc_${contentHash}`, schema_version: "5.1.0", schema_hash: `sha256:${PRIME_PIN}`,
    title: "512 Handshake — bound agreement", created_at: s.record.bound_at, status: "active",
    source: { type: "api", origin: "512 Handshake validated bound snapshot", media_type: "text/plain" },
    content_hash: `sha256:${contentHash}`, normalized_hash: `sha256:${contentHash}`,
    byte_size: Buffer.byteLength(text),
    sections: [{ id: "sec_agreement", order: 0, heading: "Bound agreement", char_start: 0, char_end: [...text].length, char_count: [...text].length }],
    passages: [{ id: "psg_agreement", section_id: "sec_agreement", order: 0, passage_type: "prose", text, char_start: 0, char_end: [...text].length }],
    model_card: [{ pass_id: "deterministic_verifier", role: "verifier",
      model_id: "deterministic/512-handshake-server-v1", provider: "512 Handshake — no AI model invoked",
      schema_version_bound: "5.1.0", inputs: [{ hash: `sha256:${contentHash}` }], eval_status: "passed",
      x_execution_kind: "deterministic_schema_and_record_validation" }],
    x_512_handshake: { receipt, kernel_record: s.record, terms_text: terms, witnessing: "Unwitnessed — not countersigned",
      // The publisher's official details (PRIME contract shape), by their own name. Absent → today's bytes.
      ...(official ? { official_details: official } : {}),
      // The participant's standing capacities as bound, each with its exact statement. Absent → today's bytes.
      ...(capacities ? { capacities } : {}) },
  };
  const schemaPath = !bundled && assetsDir === defaultAssets
    ? fileURLToPath(new URL("../../../handshake/public/schema-prime/core.v5.json", import.meta.url))
    : `${assetsDir}/core.v5.json`;
  const schemaBytes = await readFile(schemaPath);
  if (digest(schemaBytes) !== PRIME_PIN) throw new DeliveryError(503, "STOP — authoritative Schema PRIME pin mismatch.", "HANDSHAKE_SCHEMA_PRIME_PIN");
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  if (!ajv.validate(JSON.parse(schemaBytes.toString("utf8")), machine))
    throw new DeliveryError(422, `Schema PRIME validation failed: ${ajv.errorsText()}`);
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(await readFile(`${assetsDir}/agreement-font-regular.ttf`), { subset: true });
  const bold = await pdf.embedFont(await readFile(`${assetsDir}/agreement-font-bold.ttf`), { subset: true });
  pdf.setTitle("512 Handshake — bound agreement"); pdf.setProducer("512 Handshake / pdf-lib");
  pdf.setCreationDate(new Date(s.record.bound_at)); pdf.setModificationDate(new Date(s.record.bound_at));
  let page = pdf.addPage([595.28, 841.89]), y = 790;
  const supported = new Set(regular.getCharacterSet());
  for (const char of text) if (char !== "\n" && char !== "\r" && char !== "\t" && !supported.has(char.codePointAt(0)!))
    throw new DeliveryError(422, "PDF font cannot render a character in the bound agreement; no substitution performed.");
  for (const [index, line] of text.split(/\r\n|\n|\r/).entries()) {
    const font = index === 0 ? bold : regular, size = index === 0 ? 15 : 10;
    let segment = "";
    const draw = () => {
      if (y < 52) { page = pdf.addPage([595.28, 841.89]); y = 790; }
      page.drawText(segment, { x: 44, y, size, font, color: rgb(0.1, 0.15, 0.15) }); y -= 15; segment = "";
    };
    for (const char of line.replace(/\t/g, "    ")) {
      if (font.widthOfTextAtSize(segment + char, size) > 507) draw();
      segment += char;
    }
    draw();
  }
  // terms: the exact, hash-verified terms text these documents were generated from (for the VKO composer).
  return { pdf: Buffer.from(await pdf.save()), json: Buffer.from(JSON.stringify(machine, null, 2) + "\n"), receipt, terms };
}

import { readFileSync } from "node:fs";
import { generateDocuments, type Snapshot } from "./agreement-documents";
import type { AgreementContext } from "./agreement-template";
import { appendOfficialDetailsPage, validateOfficialDetails } from "./official-details";
import { appendCapacitiesPage, validateCapacities } from "./standing-capacities";
import { canonDir, parseRegistry, renderCanonAgreementPdf, type CanonContext, type RegistryEntry } from "./agreement-canon";

/**
 * The template registry is the JSON block in agreement-template/VERSIONS.md — nothing here
 * restates it. Promotion is a registry act (edit that block + CHANGELOG), never a code change.
 */
const freeze = <T>(value: T): T => {
  if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
};
export const loadRegistry = (dir = canonDir()): readonly RegistryEntry[] =>
  freeze(parseRegistry(readFileSync(`${dir}/VERSIONS.md`, "utf8")));
export const AGREEMENT_TEMPLATE_REGISTRY = loadRegistry();
export type AgreementSnapshot = Snapshot & { agreement_context?: AgreementContext | CanonContext };

/**
 * A bind's path, read from the bind itself. Only the headless path preserves the consent that the
 * verified launch envelope carried (headless-bind.ts builds agreement_context server-side from the
 * signed envelope); a browser completion's snapshot carries none, and its request schema strips
 * any such key. No other selection input exists.
 */
export const BIND_PATHS = ["headless", "browser_completion"] as const;
export type BindPath = typeof BIND_PATHS[number];
export const bindPath = (snapshot: AgreementSnapshot): BindPath =>
  (snapshot.agreement_context as { consent?: unknown } | undefined)?.consent ? "headless" : "browser_completion";

/** The template OF RECORD for a bind path. Exactly one per path; an entry with no scope covers every path. */
export function ofRecordTemplate(registry = AGREEMENT_TEMPLATE_REGISTRY, path: BindPath = "browser_completion") {
  for (const p of BIND_PATHS) {
    const n = registry.filter(t => t.status === "OF RECORD" && (!t.scope || t.scope.bind_paths.includes(p))).length;
    if (n !== 1) throw new Error(`AGREEMENT_TEMPLATE_REGISTRY_INVALID: exactly one OF RECORD required for ${p} binds.`);
  }
  return registry.find(t => t.status === "OF RECORD" && (!t.scope || t.scope.bind_paths.includes(path)))!;
}
/** OF RECORD, and either a recorded legal-review PASS or the operator's recorded promotion with review DEFERRED. */
export function requireBindingTemplate(version: string, registry = AGREEMENT_TEMPLATE_REGISTRY) {
  const t = registry.find(e => e.version === version);
  const approved = t && (t.version === "incumbent" || t.legal_review.outcome === "PASS"
    || t.decision.by === "operator" && !!t.decision.date && t.legal_review.state === "DEFERRED");
  if (!t || t.status !== "OF RECORD" || !approved)
    throw new Error(`AGREEMENT_TEMPLATE_REVIEW_REQUIRED: ${version} is not an approved OF RECORD template.`);
  return t;
}
/**
 * "As bound" pages go after the agreement's own pages: official details, then standing capacities.
 * Without either block the PDF is untouched.
 */
const withAsBoundPages = async (pdf: Buffer, snapshot: AgreementSnapshot) => {
  const od = snapshot.official_details === undefined ? undefined : validateOfficialDetails(snapshot.official_details);
  const capacities = snapshot.capacities === undefined ? undefined : validateCapacities(snapshot.capacities.map(c => c.id));
  let out = od ? await appendOfficialDetailsPage(pdf, od, snapshot.record.record_hash) : pdf;
  if (capacities) out = await appendCapacitiesPage(out, capacities, snapshot.record.record_hash);
  return out;
};
/**
 * New binds only. The template is the one OF RECORD for the bind's own path. A canon refusal is
 * thrown by name: it never falls back to another template.
 * Under the incumbent this is byte-identical to generateDocuments. Under a canon
 * version the PDF is the canon render of the same record, exact terms and signed consent; the JSON,
 * the receipt and every hash are unchanged. Filed agreements are never re-rendered.
 */
export function makeOfRecordGenerator(registry: readonly RegistryEntry[] = AGREEMENT_TEMPLATE_REGISTRY,
  dirs: { canon?: string } = {}) {
  return (async (snapshot: AgreementSnapshot) => {
    const template = requireBindingTemplate(ofRecordTemplate(registry, bindPath(snapshot)).version, registry);
    const documents = await generateDocuments(snapshot);
    if (template.renderer === "incumbent")
      return snapshot.official_details || snapshot.capacities ? { ...documents, pdf: await withAsBoundPages(documents.pdf, snapshot) } : documents;
    if (template.renderer !== "canon")
      throw new Error(`AGREEMENT_TEMPLATE_RENDERER_UNAVAILABLE: ${template.version} has no bind renderer.`);
    const context = snapshot.agreement_context as CanonContext | undefined;
    if (!context) throw new Error("AGREEMENT_CONSENT_EVIDENCE_MISSING: this bind carries no signed consent; the template of record cannot render it.");
    const rendered = await renderCanonAgreementPdf({ record: snapshot.record, termsText: documents.terms, context },
      template.version, dirs);
    return { ...documents, pdf: await withAsBoundPages(rendered.bytes, snapshot) };
  }) as typeof generateDocuments;
}
export const generateOfRecordDocuments = makeOfRecordGenerator();

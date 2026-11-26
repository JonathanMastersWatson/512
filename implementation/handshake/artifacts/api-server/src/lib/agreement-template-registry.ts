import { generateDocuments, type Snapshot } from "./agreement-documents";
import type { AgreementContext } from "./agreement-template";

type TemplateRegistration = Readonly<{
  version: string; status: "OF RECORD" | "PENDING REVIEW";
  review: Readonly<{ reviewer: string | null; date: string | null; outcome: string | null }>;
}>;
export const AGREEMENT_TEMPLATE_REGISTRY: readonly TemplateRegistration[] = Object.freeze([
  Object.freeze({ version: "incumbent", status: "OF RECORD", review: Object.freeze({
    reviewer: null, date: null, outcome: "Incumbent retained; no new review asserted",
  }) }),
  Object.freeze({ version: "0.3", status: "PENDING REVIEW", review: Object.freeze({
    reviewer: null, date: null, outcome: null,
  }) }),
]);
export type AgreementSnapshot = Snapshot & { agreement_context?: AgreementContext };
export function ofRecordTemplate() {
  const selected = AGREEMENT_TEMPLATE_REGISTRY.filter(t => t.status === "OF RECORD");
  if (selected.length !== 1) throw new Error("AGREEMENT_TEMPLATE_REGISTRY_INVALID: exactly one OF RECORD required.");
  return selected[0];
}
export function requireBindingTemplate(version: string) {
  const template = AGREEMENT_TEMPLATE_REGISTRY.find(t => t.version === version);
  if (!template || template.status !== "OF RECORD"
    || version !== "incumbent" && (!template.review.reviewer || !template.review.date || template.review.outcome !== "PASS"))
    throw new Error(`AGREEMENT_TEMPLATE_REVIEW_REQUIRED: ${version} is not an approved OF RECORD template.`);
  return template;
}
/** Binding cannot reach the pending renderer. Promotion needs an explicit recorded review and code change. */
export const generateOfRecordDocuments: typeof generateDocuments = (...args) => {
  requireBindingTemplate(ofRecordTemplate().version);
  if (ofRecordTemplate().version !== "incumbent")
    throw new Error("AGREEMENT_TEMPLATE_REVIEW_REQUIRED: incumbent remains OF RECORD.");
  return generateDocuments(...args);
};

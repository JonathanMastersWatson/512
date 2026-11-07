import { CORE_FIELDS, type FieldDefinition } from "./schema";
import { hashCanonical } from "./canonical";

export type KernelProfileSchema = {
  id: string;
  version: string;
  additionalFields: readonly FieldDefinition[];
};

export const BUY_SIDE_PROFILE_FIELDS: readonly FieldDefinition[] = [
  {
    id: "delegation.chain",
    panel: "I",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "workflow.type",
    panel: "I",
    type: "enum",
    tier: "DEEP",
    options: ["Single agent", "Swarm", "Bot", "Process", "Human + agent process"],
  },
  {
    id: "workflow.identifiers",
    panel: "I",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "workflow.vault_reference",
    panel: "I",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "workflow.chest_reference",
    panel: "I",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "counterparty.mode",
    panel: "II",
    type: "enum",
    tier: "DEEP",
    options: [
      "Named counterparties only",
      "Any onboarded counterparty whose declaration matches",
      "Open — with rationale",
    ],
  },
  {
    id: "counterparty.mode_rationale",
    panel: "II",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "counterparty.named",
    panel: "II",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "access.channels",
    panel: "II",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "access.sanctions_as_of_date",
    panel: "II",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "exit.in_flight_rule",
    panel: "III",
    type: "enum",
    tier: "DEEP",
    options: [
      "Cancel unexecuted proposals",
      "Escalate unexecuted proposals to the human",
    ],
  },
  {
    id: "change.notice_target",
    panel: "V",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "receipt.delivery_channel",
    panel: "VI",
    type: "enum",
    tier: "DEEP",
    options: ["Email", "Webhook", "In-app"],
  },
  {
    id: "receipt.delivery_target",
    panel: "VI",
    type: "text",
    tier: "DEEP",
  },
] as const;

export const VEX_COMMERCIAL_PROFILE_FIELDS: readonly FieldDefinition[] = [
  {
    id: "terms.governing_law",
    panel: "IV",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "terms.liability_insurance",
    panel: "IV",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "terms.liability_insurance_policy_number",
    panel: "IV",
    type: "identifier-with-verification-class",
    tier: "DEEP",
    sensitive: true,
  },
  {
    id: "terms.liability_insurance_coverage_limit",
    panel: "IV",
    type: "metric-with-as-of-date",
    tier: "DEEP",
    unit: "USD",
  },
  {
    id: "terms.liability_insurance_effective_date",
    panel: "IV",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "terms.liability_insurance_expiry_date",
    panel: "IV",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "terms.dispute_resolution",
    panel: "IV",
    type: "enum",
    tier: "DEEP",
    options: ["Courts", "Arbitration"],
  },
  {
    id: "terms.warranty",
    panel: "IV",
    type: "enum",
    tier: "DEEP",
    options: ["As-is", "Limited"],
  },
  {
    id: "entity.industry_identifier",
    panel: "I",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "entity.association_membership",
    panel: "I",
    type: "text",
    tier: "DEEP",
  },
] as const;

export const VEX_PRIME_FIELDS: readonly FieldDefinition[] = [
  {
    id: "vex.account_id",
    panel: "I",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "vex.channel_endpoint",
    panel: "I",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "vex.channel_object_count",
    panel: "I",
    type: "metric-with-as-of-date",
    tier: "DEEP",
  },
  {
    id: "vex.object_manifest_hash",
    panel: "I",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "vex.fetch_access_mode",
    panel: "II",
    type: "enum",
    tier: "DEEP",
    options: ["Registered accounts", "Named accounts", "Open"],
  },
  {
    id: "vex.channel_closure_behaviour",
    panel: "III",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "vex.channel_change_feed",
    panel: "V",
    type: "text",
    tier: "DEEP",
  },
  {
    id: "vex.platform_escalation",
    panel: "VI",
    type: "text",
    tier: "DEEP",
  },
] as const;

export const KERNEL_PROFILE_SCHEMAS: readonly KernelProfileSchema[] = [
  {
    id: "512-generic",
    version: "1.0.0",
    additionalFields: [],
  },
  {
    id: "512-buy-side",
    version: "1.0.0",
    additionalFields: BUY_SIDE_PROFILE_FIELDS,
  },
  {
    id: "512-vex-commercial",
    version: "1.4",
    additionalFields: VEX_COMMERCIAL_PROFILE_FIELDS,
  },
  {
    id: "vex-prime",
    version: "1.0",
    additionalFields: VEX_PRIME_FIELDS,
  },
] as const;

export function getKernelProfileSchema(
  profileId: string,
): KernelProfileSchema | undefined {
  return KERNEL_PROFILE_SCHEMAS.find((profile) => profile.id === profileId);
}

export function getAllowedFieldDefinitions(
  profileId: string,
): FieldDefinition[] | null {
  const profile = getKernelProfileSchema(profileId);
  if (!profile) return null;
  return [...CORE_FIELDS, ...profile.additionalFields];
}

export async function computeKernelProfileChecksum(
  profileId: string,
): Promise<string> {
  const profile = getKernelProfileSchema(profileId);
  if (!profile) {
    throw new Error(`Unknown kernel profile: ${profileId}`);
  }
  return hashCanonical({
    id: profile.id,
    version: profile.version,
    fields: getAllowedFieldDefinitions(profileId),
  });
}

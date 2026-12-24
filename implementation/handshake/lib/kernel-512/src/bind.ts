import { canonicalJson, sha256Hex } from "./canonical";
import {
  FIXED_ATTESTATIONS,
  CORE_FIELDS,
  KERNEL_IDENTITY_HASH,
  KERNEL_VERSION,
  WORKSHEET_VERSION,
} from "./schema";
import { computeWorksheetChecksum, WORKSHEET_CHECKSUM } from "./worksheet";
import {
  SUPPORTED_KERNEL_CHECKSUMS,
  SUPPORTED_KERNEL_RELEASES,
} from "./checks";
import { verifyBindRecordHash } from "./record-hash";
export { verifyBindRecordHash } from "./record-hash";
import type {
  BindField,
  BindRecord,
  FieldAnswer,
  IdentifierAnswer,
  MetricAnswer,
  OnboardingAttestation,
} from "./types";
import type { FieldDefinition, FieldState } from "./schema";
import {
  computeKernelProfileChecksum,
  getAllowedFieldDefinitions,
  getKernelProfileSchema,
} from "./profiles";

export type DraftField = {
  id: string;
  state: FieldState;
  value: unknown;
  as_of_date?: string;
  verification_class?: IdentifierAnswer["verification_class"];
  evidence_ref?: string;
};

export type CompileBindInput = {
  profile_id: string;
  profile_version: string;
  profile_checksum: string;
  bound_at: string;
  prior_record_hash: string | null;
  field_definitions: FieldDefinition[];
  fields: DraftField[];
  onboarding: OnboardingAttestation;
  change_notice_reference?: string;
};

function validIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasOnlyKeys(
  value: Record<string, unknown>,
  allowedKeys: readonly string[],
): boolean {
  return Object.keys(value).every((key) => allowedKeys.includes(key));
}

function validDateTime(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validateAnswer(
  definition: FieldDefinition,
  state: FieldState,
  value: unknown,
  field: DraftField,
): FieldAnswer {
  if (state === "declared_null") return null;
  if (state === "undeclared") {
    throw new Error(
      `Field ${definition.id} is undeclared and cannot be bound.`,
    );
  }

  switch (definition.type) {
    case "text":
    case "contact":
      if (!isNonEmptyString(value)) {
        throw new Error(`Field ${definition.id} needs a non-empty value.`);
      }
      return value.trim();
    case "enum":
      if (
        !isNonEmptyString(value) ||
        !definition.options?.includes(value.trim())
      ) {
        throw new Error(`Field ${definition.id} has a value outside its enum.`);
      }
      return value.trim();
    case "identifier-with-verification-class": {
      if (!isNonEmptyString(value)) {
        throw new Error(`Identifier field ${definition.id} needs a value.`);
      }
      const verificationClass = field.verification_class;
      if (
        verificationClass !== "self_asserted" &&
        verificationClass !== "verifiable" &&
        verificationClass !== "verified"
      ) {
        throw new Error(
          `Identifier field ${definition.id} needs a verification class.`,
        );
      }
      if (definition.sensitive) {
        if (verificationClass !== "verified") {
          throw new Error(
            `Sensitive identifier ${definition.id} must be verified before it is discarded.`,
          );
        }
        if (!isNonEmptyString(field.evidence_ref)) {
          throw new Error(
            `Sensitive identifier ${definition.id} needs a verification evidence reference.`,
          );
        }
        return {
          verification_class: verificationClass,
          evidence_ref: field.evidence_ref.trim(),
          verification_claim: "verified_without_retention",
        };
      }
      return {
        identifier: value.trim(),
        verification_class: verificationClass,
        ...(field.evidence_ref
          ? { evidence_ref: field.evidence_ref.trim() }
          : {}),
      };
    }
    case "metric-with-as-of-date": {
      const metric = Number(value);
      if (
        typeof value !== "number" &&
        (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value))
      ) {
        throw new Error(`Metric field ${definition.id} needs a valid number.`);
      }
      if (!Number.isFinite(metric) || metric < 0) {
        throw new Error(`Metric field ${definition.id} must be non-negative.`);
      }
      if (!field.as_of_date || !validIsoDate(field.as_of_date)) {
        throw new Error(
          `Metric field ${definition.id} needs a valid as-of date.`,
        );
      }
      const answer: MetricAnswer = {
        value: metric,
        unit: definition.unit ?? "unspecified",
        as_of_date: field.as_of_date,
      };
      return answer;
    }
    default: {
      const exhaustive: never = definition.type;
      throw new Error(`Unsupported field type: ${exhaustive}`);
    }
  }
}

function canonicalizeField(
  definition: FieldDefinition,
  draft: DraftField,
): BindField {
  const answer = validateAnswer(definition, draft.state, draft.value, draft);
  return {
    id: definition.id,
    type: definition.type,
    state: draft.state,
    value: answer,
  };
}

function compileTermsReferences(fields: BindField[]) {
  const values = new Map(fields.map((field) => [field.id, field] as const));
  const uriField = values.get("terms.reference_uri");
  const versionField = values.get("terms.version");
  const hashField = values.get("terms.hash");
  if (
    uriField?.state !== "declared_value" ||
    versionField?.state !== "declared_value" ||
    hashField?.state !== "declared_value"
  ) {
    return [];
  }
  const hashValue = hashField.value;
  const hash =
    typeof hashValue === "object" &&
    hashValue !== null &&
    "identifier" in hashValue
      ? ((hashValue as IdentifierAnswer).identifier ?? "")
      : "";
  if (
    typeof uriField.value !== "string" ||
    typeof versionField.value !== "string" ||
    !/^[a-f0-9]{64}$/i.test(hash)
  ) {
    return [];
  }
  return [
    {
      uri: uriField.value,
      version: versionField.value,
      hash: hash.toLowerCase(),
    },
  ];
}

export async function compileBindRecord(
  input: CompileBindInput,
): Promise<BindRecord & { readonly canonical_payload: string }> {
  if (!input.profile_id.trim() || !input.profile_version.trim()) {
    throw new Error("A profile id and version are required.");
  }
  if (!/^[a-f0-9]{64}$/i.test(input.profile_checksum)) {
    throw new Error("A valid profile checksum is required.");
  }
  if (Number.isNaN(Date.parse(input.bound_at))) {
    throw new Error("bound_at must be a valid date-time.");
  }

  const definitions = new Map(
    input.field_definitions.map(
      (definition) => [definition.id, definition] as const,
    ),
  );
  if (definitions.size !== input.field_definitions.length) {
    throw new Error("Field definitions contain duplicate identifiers.");
  }
  for (const coreField of CORE_FIELDS) {
    if (!definitions.has(coreField.id)) {
      throw new Error(`Required canonical field is missing: ${coreField.id}`);
    }
  }

  const drafts = new Map(
    input.fields.map((field) => [field.id, field] as const),
  );
  if (drafts.size !== input.fields.length) {
    throw new Error("Draft fields contain duplicate identifiers.");
  }
  if (drafts.size !== definitions.size) {
    throw new Error(
      "Every active field must have exactly one declaration state.",
    );
  }
  for (const draft of input.fields) {
    if (!definitions.has(draft.id)) {
      throw new Error(`Draft contains an unknown field: ${draft.id}`);
    }
  }

  const fields = input.field_definitions
    .map((definition) => {
      const draft = drafts.get(definition.id);
      if (!draft) {
        throw new Error(`Draft is missing field ${definition.id}.`);
      }
      return canonicalizeField(definition, draft);
    })
    .sort((left, right) =>
      left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
    );
  const termsReferences = compileTermsReferences(fields);
  const payloadWithoutHash = {
    schema: "512.bind-record/1" as const,
    kernel_checksum: KERNEL_IDENTITY_HASH,
    kernel_version: KERNEL_VERSION,
    profile_id: input.profile_id,
    profile_version: input.profile_version,
    profile_checksum: input.profile_checksum.toLowerCase(),
    worksheet_version: WORKSHEET_VERSION,
    worksheet_checksum: WORKSHEET_CHECKSUM,
    bound_at: new Date(input.bound_at).toISOString(),
    prior_record_hash: input.prior_record_hash,
    fields,
    attestations: {
      onboarding: {
        ...input.onboarding,
        consented_at: new Date(input.onboarding.consented_at).toISOString(),
      },
      fixed: Object.fromEntries(
        FIXED_ATTESTATIONS.map(({ id, statement }) => [id, statement]),
      ),
      change_notice_reference: input.change_notice_reference?.trim() ?? "",
    },
    terms_references: termsReferences,
  };
  const canonicalPayloadString = canonicalJson(payloadWithoutHash);
  const recordHash = await sha256Hex(canonicalPayloadString);
  const canonicalPayload = JSON.parse(canonicalPayloadString) as Omit<
    BindRecord,
    "record_hash"
  >;
  const record = {
    ...canonicalPayload,
    record_hash: recordHash,
  };
  Object.defineProperty(record, "canonical_payload", {
    value: canonicalPayloadString,
    enumerable: false,
    configurable: false,
    writable: false,
  });
  return record as typeof record & { readonly canonical_payload: string };
}

export function hasUndeclaredFields(fields: Array<Pick<BindField, "state">>) {
  return fields.some((field) => field.state === "undeclared");
}

function validateBoundValue(
  definition: FieldDefinition,
  state: unknown,
  value: unknown,
): string[] {
  if (state !== "declared_value" && state !== "declared_null") {
    return [`Field ${definition.id} must be declared or explicitly null.`];
  }
  if (state === "declared_null") {
    return value === null
      ? []
      : [`Field ${definition.id} has a non-null value for declared_null.`];
  }
  if (value === null || value === undefined) {
    return [`Field ${definition.id} has no value for declared_value.`];
  }

  switch (definition.type) {
    case "text":
    case "contact":
      return isNonEmptyString(value)
        ? []
        : [`Field ${definition.id} must be a non-empty string.`];
    case "enum":
      return isNonEmptyString(value) &&
        definition.options?.includes(value.trim())
        ? []
        : [`Field ${definition.id} is outside its declared enum.`];
    case "metric-with-as-of-date":
      if (
        !isPlainRecord(value) ||
        !hasOnlyKeys(value, ["value", "unit", "as_of_date"]) ||
        typeof value.value !== "number" ||
        !Number.isFinite(value.value) ||
        value.value < 0 ||
        value.unit !== (definition.unit ?? "unspecified") ||
        typeof value.as_of_date !== "string" ||
        !validIsoDate(value.as_of_date)
      ) {
        return [
          `Metric field ${definition.id} has an invalid value or as-of date.`,
        ];
      }
      return [];
    case "identifier-with-verification-class": {
      if (!isPlainRecord(value)) {
        return [
          `Identifier field ${definition.id} must include a verification class.`,
        ];
      }
      if (
        !hasOnlyKeys(value, [
          "identifier",
          "verification_class",
          "evidence_ref",
          "verification_claim",
        ])
      ) {
        return [`Identifier field ${definition.id} contains unsupported data.`];
      }
      const verificationClass = value.verification_class;
      if (
        verificationClass !== "self_asserted" &&
        verificationClass !== "verifiable" &&
        verificationClass !== "verified"
      ) {
        return [
          `Identifier field ${definition.id} has an invalid verification class.`,
        ];
      }
      if (definition.sensitive) {
        if (
          Object.hasOwn(value, "identifier") ||
          verificationClass !== "verified" ||
          value.verification_claim !== "verified_without_retention" ||
          !isNonEmptyString(value.evidence_ref)
        ) {
          return [
            `Sensitive identifier ${definition.id} must omit its value and retain a verified evidence reference.`,
          ];
        }
        return [];
      }
      if (!isNonEmptyString(value.identifier)) {
        return [`Identifier field ${definition.id} needs a value.`];
      }
      if (
        definition.id === "terms.hash" &&
        !/^[a-f0-9]{64}$/i.test(value.identifier)
      ) {
        return ["terms.hash must be a 64-character SHA-256 value."];
      }
      if (
        verificationClass === "verified" &&
        !isNonEmptyString(value.evidence_ref)
      ) {
        return [
          `Verified identifier ${definition.id} needs an evidence reference.`,
        ];
      }
      return [];
    }
    default: {
      const exhaustive: never = definition.type;
      return [`Unsupported field type ${exhaustive}.`];
    }
  }
}

export function validateBindRecordShape(
  value: unknown,
): { ok: true; record: BindRecord } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!isPlainRecord(value)) {
    return { ok: false, errors: ["Bind record must be a JSON object."] };
  }
  const record = value as unknown as BindRecord;
  if (
    !hasOnlyKeys(record as unknown as Record<string, unknown>, [
      "schema",
      "kernel_checksum",
      "kernel_version",
      "profile_id",
      "profile_version",
      "profile_checksum",
      "worksheet_version",
      "worksheet_checksum",
      "bound_at",
      "prior_record_hash",
      "fields",
      "attestations",
      "terms_references",
      "record_hash",
    ])
  ) {
    errors.push("Bind record contains unsupported top-level data.");
  }

  if (record.schema !== "512.bind-record/1") {
    errors.push("Unsupported bind record schema.");
  }
  if (
    !SUPPORTED_KERNEL_CHECKSUMS.includes(
      record.kernel_checksum as (typeof SUPPORTED_KERNEL_CHECKSUMS)[number],
    )
  ) {
    errors.push(
      "Bind record kernel checksum does not match the trusted kernel.",
    );
  }
  const matchedRelease = SUPPORTED_KERNEL_RELEASES.find(
    (release) =>
      release.kernel_version === record.kernel_version &&
      release.kernel_checksum === record.kernel_checksum,
  );
  if (!matchedRelease) {
    errors.push("Bind record kernel version is unsupported.");
  }
  if (record.worksheet_version !== WORKSHEET_VERSION) {
    errors.push("Bind record worksheet version is unsupported.");
  }
  if (
    record.worksheet_checksum !==
    (matchedRelease?.worksheet_checksum ?? WORKSHEET_CHECKSUM)
  ) {
    errors.push(
      "Bind record worksheet checksum does not match the canonical worksheet.",
    );
  }
  if (!isNonEmptyString(record.profile_id)) {
    errors.push("Bind record profile id is missing.");
  }
  if (!isNonEmptyString(record.profile_version)) {
    errors.push("Bind record profile version is missing.");
  }
  if (!/^[a-f0-9]{64}$/i.test(record.profile_checksum ?? "")) {
    errors.push("Bind record profile checksum is invalid.");
  }
  if (!validDateTime(record.bound_at)) {
    errors.push("Bind record bound_at is invalid.");
  }
  if (
    record.prior_record_hash !== null &&
    !/^[a-f0-9]{64}$/i.test(record.prior_record_hash ?? "")
  ) {
    errors.push("Bind record prior_record_hash is invalid.");
  }
  if (!/^[a-f0-9]{64}$/i.test(record.record_hash ?? "")) {
    errors.push("Bind record record_hash is invalid.");
  }

  const profile = getKernelProfileSchema(record.profile_id ?? "");
  if (!profile) {
    errors.push("Bind record profile id is not registered.");
  } else if (record.profile_version !== profile.version) {
    errors.push("Bind record profile version is unsupported.");
  }
  const allowedFields = getAllowedFieldDefinitions(record.profile_id ?? "");

  if (!Array.isArray(record.fields)) {
    errors.push("Bind record fields must be an array.");
  } else if (!allowedFields) {
    errors.push("Bind record has no registered field schema.");
  } else {
    const ids = record.fields.map((field) =>
      isPlainRecord(field) && typeof field.id === "string" ? field.id : "",
    );
    if (new Set(ids).size !== ids.length) {
      errors.push("Bind record contains duplicate field identifiers.");
    }
    if (ids.join("\n") !== [...ids].sort().join("\n")) {
      errors.push("Bind record fields are not in canonical identifier order.");
    }
    const definitions = new Map(
      allowedFields.map((field) => [field.id, field]),
    );
    const present = new Set(ids);
    for (const requiredField of CORE_FIELDS) {
      if (!present.has(requiredField.id)) {
        errors.push(
          `Bind record is missing canonical field ${requiredField.id}.`,
        );
      }
    }
    for (const field of record.fields) {
      if (!isPlainRecord(field) || typeof field.id !== "string") {
        errors.push("Bind record contains a malformed field.");
        continue;
      }
      if (!hasOnlyKeys(field, ["id", "type", "state", "value"])) {
        errors.push(`Bind record field ${field.id} contains unsupported data.`);
      }
      const definition = definitions.get(field.id);
      if (!definition) {
        errors.push(`Bind record contains unknown field ${field.id}.`);
        continue;
      }
      if (field.type !== definition.type) {
        errors.push(
          `Bind record field ${field.id} has an incorrect field type.`,
        );
        continue;
      }
      errors.push(...validateBoundValue(definition, field.state, field.value));
    }
  }

  if (!isPlainRecord(record.attestations)) {
    errors.push("Bind record attestations are missing.");
  } else {
    if (
      !hasOnlyKeys(record.attestations, [
        "onboarding",
        "fixed",
        "change_notice_reference",
      ])
    ) {
      errors.push("Bind record attestations contain unsupported data.");
    }
    const onboarding = record.attestations.onboarding;
    const fixed = record.attestations.fixed;
    if (!isPlainRecord(onboarding)) {
      errors.push("Onboarding attestation is missing.");
    } else {
      if (
        !hasOnlyKeys(onboarding, [
          "consent",
          "consented_at",
          "screen_version",
          "evidence_ref",
          "terms_hash",
          "terms_retrievable_attested",
          "terms_evidence_ref",
        ])
      ) {
        errors.push("Onboarding attestation contains unsupported data.");
      }
      if (typeof onboarding.consent !== "boolean") {
        errors.push("Onboarding consent must be an explicit boolean.");
      }
      if (onboarding.screen_version !== "00/1") {
        errors.push("Onboarding screen version is unsupported.");
      }
      if (!validDateTime(onboarding.consented_at)) {
        errors.push("Onboarding consent time is invalid.");
      }
      if (!isNonEmptyString(onboarding.evidence_ref)) {
        errors.push("Onboarding evidence reference is missing.");
      }
      if (!/^[a-f0-9]{64}$/i.test(onboarding.terms_hash ?? "")) {
        errors.push("Onboarding terms hash is invalid.");
      }
      if (typeof onboarding.terms_retrievable_attested !== "boolean") {
        errors.push("Terms retrievability must be explicitly attested.");
      }
      if (!isNonEmptyString(onboarding.terms_evidence_ref)) {
        errors.push("Terms evidence reference is missing.");
      }
    }
    if (!isPlainRecord(fixed)) {
      errors.push("Fixed kernel attestations are missing.");
    } else {
      if (
        !hasOnlyKeys(fixed, ["prior_records", "versioning", "failure_behavior"])
      ) {
        errors.push("Fixed attestations contain unsupported data.");
      }
      const expected = Object.fromEntries(
        FIXED_ATTESTATIONS.map(({ id, statement }) => [id, statement]),
      );
      if (canonicalJson(fixed) !== canonicalJson(expected)) {
        errors.push("Fixed kernel attestations were changed.");
      }
    }
    if (typeof record.attestations.change_notice_reference !== "string") {
      errors.push("Change notice reference must be a string.");
    }
  }

  if (!Array.isArray(record.terms_references)) {
    errors.push("terms_references must be an array.");
  } else {
    for (const reference of record.terms_references) {
      if (
        !isPlainRecord(reference) ||
        !hasOnlyKeys(reference, ["uri", "version", "hash"]) ||
        typeof reference.uri !== "string" ||
        typeof reference.version !== "string" ||
        typeof reference.hash !== "string"
      ) {
        errors.push("A terms reference is malformed.");
        continue;
      }
      if (
        !/^https?:\/\//i.test(reference.uri) ||
        reference.version.trim().length === 0 ||
        !/^[a-f0-9]{64}$/i.test(reference.hash)
      ) {
        errors.push("A terms reference URI, version, or hash is invalid.");
      }
    }
    if (
      Array.isArray(record.fields) &&
      record.fields.every(
        (field) => isPlainRecord(field) && typeof field.id === "string",
      )
    ) {
      const expectedReferences = compileTermsReferences(record.fields);
      if (
        canonicalJson(record.terms_references) !==
        canonicalJson(expectedReferences)
      ) {
        errors.push("terms_references do not match the bound terms fields.");
      }
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, record };
}

export async function validateBindRecord(
  value: unknown,
): Promise<{ ok: true; record: BindRecord } | { ok: false; errors: string[] }> {
  const shape = validateBindRecordShape(value);
  if (!shape.ok) return shape;
  if (
    (await computeKernelProfileChecksum(shape.record.profile_id)) !==
    shape.record.profile_checksum
  ) {
    return {
      ok: false,
      errors: [
        "Bind record profile checksum does not match its registered schema.",
      ],
    };
  }
  if (!(await verifyBindRecordHash(shape.record))) {
    return {
      ok: false,
      errors: ["Bind record hash does not match its canonical payload."],
    };
  }
  return shape;
}

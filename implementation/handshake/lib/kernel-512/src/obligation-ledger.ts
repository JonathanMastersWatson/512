import { functionSourceForIntegrity, hashCanonical } from "./canonical";

export const OBLIGATION_LEDGER_VERSION = "512-obligation-fold/1.0.0";

export const OBLIGATION_STATES = [
  "open",
  "settled",
  "overdue",
  "disputed",
  "voided",
] as const;

export type ObligationState = (typeof OBLIGATION_STATES)[number];

export type ObligationActor = {
  role: "gate" | "settlement_rail" | "human";
  id: string;
};

export type Obligation = {
  obligation_id: string;
  obligor: string;
  obligee: string;
  amount: string;
  currency: string;
  terms_ref: {
    version: string;
    sha256: string;
  };
  evidence_ref: string;
  state: "open";
  due_condition: string;
};

export type ObligationTransitionEvent = {
  obligation_id: string;
  from: ObligationState | null;
  to: ObligationState;
  actor: ObligationActor;
  settlement_ref?: string;
  reason?: string;
  /** Present only on the creation transition so a fold can verify the object. */
  obligation?: Obligation;
};

export type ObligationLedgerEntry = {
  obligation: Obligation;
  current_state: ObligationState;
  last_transition_index: number;
};

export type ObligationLedgerView = {
  witness_head: string;
  arrears_clear: boolean;
  obligations: ObligationLedgerEntry[];
};

const SHA256_PATTERN = /^[a-f0-9]{64}$/i;
const POSITIVE_DECIMAL_PATTERN = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;

export function assertPositiveDecimal(value: string): void {
  if (typeof value !== "string" || !POSITIVE_DECIMAL_PATTERN.test(value)) {
    throw new TypeError(
      "Obligation amounts must be positive base-10 decimal strings.",
    );
  }
  if (!/[1-9]/.test(value)) {
    throw new TypeError("Obligation amounts must be greater than zero.");
  }
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isSha256(value: unknown): value is string {
  return typeof value === "string" && SHA256_PATTERN.test(value);
}

function isObligationState(value: unknown): value is ObligationState {
  return (
    typeof value === "string" &&
    (OBLIGATION_STATES as readonly string[]).includes(value)
  );
}

function assertActor(actor: ObligationActor): void {
  if (
    !actor ||
    !["gate", "settlement_rail", "human"].includes(actor.role) ||
    !nonEmptyString(actor.id)
  ) {
    throw new TypeError("Obligation transitions require a named actor.");
  }
}

function assertObligationFields(
  obligation: Omit<Obligation, "obligation_id">,
): void {
  if (!nonEmptyString(obligation.obligor)) {
    throw new TypeError("An obligation requires an obligor.");
  }
  if (!nonEmptyString(obligation.obligee)) {
    throw new TypeError("An obligation requires an obligee.");
  }
  assertPositiveDecimal(obligation.amount);
  if (!/^[A-Z]{3}$/.test(obligation.currency)) {
    throw new TypeError("Obligation currency must be a three-letter code.");
  }
  if (!nonEmptyString(obligation.terms_ref.version)) {
    throw new TypeError("An obligation requires a terms version.");
  }
  if (!isSha256(obligation.terms_ref.sha256)) {
    throw new TypeError("An obligation requires a valid terms SHA-256.");
  }
  if (!isSha256(obligation.evidence_ref)) {
    throw new TypeError("An obligation requires a valid evidence SHA-256.");
  }
  if (obligation.state !== "open") {
    throw new TypeError("A newly created obligation must start open.");
  }
  if (!nonEmptyString(obligation.due_condition)) {
    throw new TypeError("An obligation requires its stated due condition.");
  }
}

export async function createObligation(input: {
  obligor: string;
  obligee: string;
  amount: string;
  currency: string;
  terms_ref: { version: string; sha256: string };
  evidence_ref: string;
  due_condition: string;
}): Promise<Obligation> {
  const payload: Omit<Obligation, "obligation_id"> = {
    obligor: input.obligor,
    obligee: input.obligee,
    amount: input.amount,
    currency: input.currency,
    terms_ref: {
      version: input.terms_ref.version,
      sha256: input.terms_ref.sha256,
    },
    evidence_ref: input.evidence_ref,
    state: "open",
    due_condition: input.due_condition,
  };
  assertObligationFields(payload);
  return {
    obligation_id: await hashCanonical(payload),
    ...payload,
  };
}

export function createObligationCreationEvent(
  obligation: Obligation,
  actorId = "512-commit-gate",
): ObligationTransitionEvent {
  if (!isSha256(obligation.obligation_id)) {
    throw new TypeError("The obligation ID must be a SHA-256 hash.");
  }
  if (!nonEmptyString(actorId)) {
    throw new TypeError("The gate actor ID must not be empty.");
  }
  return {
    obligation_id: obligation.obligation_id,
    from: null,
    to: "open",
    actor: { role: "gate", id: actorId.trim() },
    obligation,
  };
}

function canTransition(from: ObligationState, to: ObligationState): boolean {
  const allowed: Record<ObligationState, readonly ObligationState[]> = {
    open: ["settled", "overdue", "disputed", "voided"],
    overdue: ["settled", "disputed", "voided"],
    disputed: ["settled", "voided"],
    settled: [],
    voided: [],
  };
  return allowed[from].includes(to);
}

async function verifyCreatedObligation(obligation: Obligation): Promise<void> {
  const { obligation_id, ...payload } = obligation;
  assertObligationFields(payload);
  if (
    !isSha256(obligation_id) ||
    (await hashCanonical(payload)) !== obligation_id
  ) {
    throw new Error("Obligation ID does not match its canonical JSON content.");
  }
}

function validateTransitionDetails(event: ObligationTransitionEvent): void {
  assertActor(event.actor);
  if (event.to === "settled") {
    if (
      event.actor.role !== "settlement_rail" ||
      !nonEmptyString(event.settlement_ref)
    ) {
      throw new Error(
        "Settlement transitions require a settlement-rail actor and reference.",
      );
    }
  }
  if (event.to === "overdue" && event.actor.role !== "settlement_rail") {
    throw new Error("Overdue transitions require a settlement-rail actor.");
  }
  if (event.to === "disputed") {
    if (event.actor.role !== "human" || !nonEmptyString(event.reason)) {
      throw new Error(
        "Dispute transitions require a human actor and a reason.",
      );
    }
  }
}

/**
 * Folds ordered transition payloads already read from a verified witness chain.
 * Chain authentication and witness-head verification remain the caller's job.
 */
export async function foldObligationLedger(
  events: readonly ObligationTransitionEvent[],
  witnessHead: string,
): Promise<ObligationLedgerView> {
  if (!isSha256(witnessHead)) {
    throw new TypeError("The ledger fold requires a witness-head SHA-256.");
  }

  const entries = new Map<string, ObligationLedgerEntry>();
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    if (
      !event ||
      !isSha256(event.obligation_id) ||
      !isObligationState(event.to) ||
      (event.from !== null && !isObligationState(event.from))
    ) {
      throw new TypeError(`Invalid obligation transition at index ${index}.`);
    }
    validateTransitionDetails(event);

    if (event.from === null) {
      if (
        event.to !== "open" ||
        event.actor.role !== "gate" ||
        !event.obligation ||
        entries.has(event.obligation_id)
      ) {
        throw new Error(
          `Invalid or duplicate obligation creation at index ${index}.`,
        );
      }
      await verifyCreatedObligation(event.obligation);
      if (event.obligation.obligation_id !== event.obligation_id) {
        throw new Error(
          `Creation event ID does not match its obligation at index ${index}.`,
        );
      }
      entries.set(event.obligation_id, {
        obligation: event.obligation,
        current_state: "open",
        last_transition_index: index,
      });
      continue;
    }

    if (event.obligation) {
      throw new Error(
        `Only a creation transition may contain an obligation object (index ${index}).`,
      );
    }
    const current = entries.get(event.obligation_id);
    if (!current || current.current_state !== event.from) {
      throw new Error(
        `Transition source does not match the folded state at index ${index}.`,
      );
    }
    if (!canTransition(current.current_state, event.to)) {
      throw new Error(
        `Illegal obligation transition ${current.current_state} -> ${event.to} at index ${index}.`,
      );
    }
    entries.set(event.obligation_id, {
      ...current,
      current_state: event.to,
      last_transition_index: index,
    });
  }

  const obligations = [...entries.values()].sort((left, right) =>
    left.obligation.obligation_id < right.obligation.obligation_id
      ? -1
      : left.obligation.obligation_id > right.obligation.obligation_id
        ? 1
        : 0,
  );
  return {
    witness_head: witnessHead.toLowerCase(),
    arrears_clear: obligations.every(
      (entry) => entry.current_state !== "overdue",
    ),
    obligations,
  };
}

export function buildObligationLedgerSourceManifest() {
  return {
    version: OBLIGATION_LEDGER_VERSION,
    states: OBLIGATION_STATES,
    sources: {
      assertPositiveDecimal: functionSourceForIntegrity(assertPositiveDecimal),
      nonEmptyString: functionSourceForIntegrity(nonEmptyString),
      isSha256: functionSourceForIntegrity(isSha256),
      isObligationState: functionSourceForIntegrity(isObligationState),
      assertActor: functionSourceForIntegrity(assertActor),
      assertObligationFields: functionSourceForIntegrity(
        assertObligationFields,
      ),
      createObligation: functionSourceForIntegrity(createObligation),
      createObligationCreationEvent: functionSourceForIntegrity(
        createObligationCreationEvent,
      ),
      canTransition: functionSourceForIntegrity(canTransition),
      verifyCreatedObligation: functionSourceForIntegrity(
        verifyCreatedObligation,
      ),
      validateTransitionDetails: functionSourceForIntegrity(
        validateTransitionDetails,
      ),
      foldObligationLedger: functionSourceForIntegrity(foldObligationLedger),
    },
  };
}

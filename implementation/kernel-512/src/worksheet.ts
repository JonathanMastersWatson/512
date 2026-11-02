import { hashCanonical } from "./canonical";
import { WORKSHEET_MANIFEST } from "./schema";

export const WORKSHEET_CHECKSUM =
  "6219b02cdf0f4c09b01f6d52d0c465c0f78c507a1ce0ae599979a54741f2a171";

export async function computeWorksheetChecksum(): Promise<string> {
  return hashCanonical(WORKSHEET_MANIFEST);
}

export async function verifyWorksheetIntegrity(): Promise<
  | { ok: true; computed: string }
  | { ok: false; failed_self_check: string; computed: string }
> {
  const computed = await computeWorksheetChecksum();
  if (computed !== WORKSHEET_CHECKSUM) {
    return {
      ok: false,
      failed_self_check: "worksheet_checksum",
      computed,
    };
  }
  return { ok: true, computed };
}

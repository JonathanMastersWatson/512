import { hashCanonical } from "./canonical";
import { WORKSHEET_MANIFEST } from "./schema";

export const WORKSHEET_CHECKSUM =
  "64e9fd950c1645e968872c7f0b55a8421aa66c3daaea48793439616b8166ee02";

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

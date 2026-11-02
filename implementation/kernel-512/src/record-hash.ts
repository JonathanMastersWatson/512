import { hashCanonical } from "./canonical";
import type { BindRecord } from "./types";

export async function verifyBindRecordHash(
  record: BindRecord,
): Promise<boolean> {
  const { record_hash, ...payload } = record;
  return (await hashCanonical(payload)) === record_hash;
}

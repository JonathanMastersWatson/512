import { pgTable, text, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

// Metadata only. Artifact bytes are private App Storage objects, never database blobs.
export const handshakeHandoffs = pgTable("handshake_deliveries", {
  id: text("id").primaryKey(),
  handoffId: text("handoff_id").unique(),
  launchJti: text("launch_jti").unique(),
  recordHash: text("record_hash").unique(),
  accessHash: text("access_hash").notNull(),
  state: text("state").notNull(),
  metadata: jsonb("metadata").notNull(),
  nextAttempt: timestamp("next_attempt", { withTimezone: true }),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
});
export const insertHandshakeHandoffSchema = createInsertSchema(handshakeHandoffs);
export type HandshakeHandoff = typeof handshakeHandoffs.$inferSelect;

import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

// Server-only key store. Never select this table into an API response or log.
export const handshakeReturnKeys = pgTable("handshake_return_keys", {
  keyId: text("key_id").primaryKey(),
  privateKeyPem: text("private_key_pem").notNull(),
  publicKey: text("public_key").notNull(),
  fingerprint: text("fingerprint").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const insertHandshakeReturnKeySchema = createInsertSchema(handshakeReturnKeys);
export type HandshakeReturnKey = typeof handshakeReturnKeys.$inferSelect;

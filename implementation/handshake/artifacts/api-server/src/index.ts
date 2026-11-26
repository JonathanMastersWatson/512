import { logger } from "./lib/logger";
import { initializeReturnKey } from "./lib/return-key-store";
import { resolveVerificationTrust } from "./lib/prime-identity";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

try {
  const result = await initializeReturnKey();
  logger.info({ outcome: result.outcome }, result.message);
  try {
    await resolveVerificationTrust();
    logger.info("PRIME trust checked; verification will check trust before each request.");
  } catch (error) {
    logger.warn({ reason: error instanceof Error ? error.message : "Trust check failed." },
      "PRIME verification unavailable; requests will fail closed until trust checks pass.");
  }
  // No request handlers or outbox worker start before key initialization commits.
  const { default: app } = await import("./app");
  app.listen(port, (err) => {
    if (err) {
      logger.error("Error listening on port");
      process.exit(1);
    }
    logger.info({ port }, "Server listening");
  });
} catch {
  // Never log raw database/crypto exceptions or their parameter detail.
  logger.error("Return key initialization failed; server not started. No key was replaced.");
  process.exit(1);
}

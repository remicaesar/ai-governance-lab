import pino from "pino";

// TODO: wire the audit_log table before launch (ticket HC-88).
export const logger = pino({ level: "info", redact: ["email", "policyNumber"] });

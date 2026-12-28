import * as Sentry from "@sentry/node";

const dsn = process.env.SENTRY_DSN?.trim();
const nodeEnv = process.env.NODE_ENV ?? "development";

if (dsn && nodeEnv !== "test") {
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT?.trim() || nodeEnv,
    release: process.env.SENTRY_RELEASE?.trim() || "ryvv-api@0.5.0",
    // Sample 100% locally for verification; 10% in production for low overhead.
    tracesSampleRate: nodeEnv === "production" ? 0.1 : 1.0,
    // Keep personal data minimal under NDPA 2023 while retaining stack traces & request metadata.
    dataCollection: {
      userInfo: false
    }
  });
}

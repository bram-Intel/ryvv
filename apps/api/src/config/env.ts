import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default("0.0.0.0"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgresql://ryvv:ryvv_dev_password@localhost:5432/ryvv_dev"),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32)
    .default("ryvv-dev-access-secret-replace-in-production-64chars-minimum"),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32)
    .default("ryvv-dev-refresh-secret-replace-in-production-64chars-minimum"),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).default(900), // 15 min
  JWT_REFRESH_TTL_SECONDS: z.coerce.number().int().min(3600).default(30 * 24 * 3600), // 30 days
  OTP_DEV_BYPASS: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === "true")
    .default(true),
  TERMII_API_KEY: z.string().optional(),
  TERMII_SENDER_ID: z.string().default("RYVV"),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("RYVV <no-reply@send.ryvv.net>"),
  /** Comma-separated Google OAuth 2.0 Client IDs (Web, Android, iOS) for server-side ID token verification */
  GOOGLE_OAUTH_CLIENT_IDS: z.string().optional(),
  /** Firebase Cloud Messaging HTTP v1 service account (free tier, no billing card required) */
  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET_NAME: z.string().default("ryvv-kyc-media"),
  PAYSTACK_SECRET_KEY: z.string().optional(),
  PAYSTACK_WEBHOOK_SECRET: z.string().default("ryvv-dev-paystack-webhook-secret"),
  SENTRY_DSN: z.string().optional(),
  SENTRY_ENVIRONMENT: z.string().optional(),
  SENTRY_RELEASE: z.string().optional(),
  /** Optional Agora RTC credentials (10,000 free voice minutes/month for private in-app calls) */
  AGORA_APP_ID: z.string().optional(),
  AGORA_APP_CERTIFICATE: z.string().optional(),
  CORS_ORIGIN: z.string().default("*")
});

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  return envSchema.parse(source);
}

import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar
} from "drizzle-orm/pg-core";
import { otpChannelEnum, otpPurposeEnum, userRoleEnum } from "./enums.js";

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    phoneE164: varchar("phone_e164", { length: 20 }).unique(),
    email: varchar("email", { length: 255 }).unique(),
    phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true }),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    fullName: varchar("full_name", { length: 120 }),
    avatarUrl: text("avatar_url"),
    role: userRoleEnum("role").notNull().default("RIDER"),
    isActive: boolean("is_active").notNull().default(true),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_users_role_active").on(table.role, table.isActive)
  ]
);

export const otpChallenges = pgTable(
  "otp_challenges",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    target: varchar("target", { length: 255 }).notNull(),
    channel: otpChannelEnum("channel").notNull(),
    purpose: otpPurposeEnum("purpose").notNull().default("LOGIN"),
    codeHash: varchar("code_hash", { length: 128 }).notNull(),
    salt: varchar("salt", { length: 64 }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    ipAddress: varchar("ip_address", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_otp_challenges_target_created").on(table.target, table.createdAt)
  ]
);

/**
 * Refresh token sessions with family-based reuse detection:
 * Replaying an already-rotated token revokes the entire family immediately.
 */
export const refreshSessions = pgTable(
  "refresh_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    familyId: uuid("family_id").notNull(),
    tokenHash: varchar("token_hash", { length: 128 }).notNull().unique(),
    deviceInfo: varchar("device_info", { length: 255 }),
    ipAddress: varchar("ip_address", { length: 64 }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    replacedBySessionId: uuid("replaced_by_session_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_refresh_sessions_user").on(table.userId),
    index("idx_refresh_sessions_family").on(table.familyId)
  ]
);

/** Device push notification tokens for Firebase FCM HTTP v1 & Expo Go testing */
export const devicePushTokens = pgTable(
  "device_push_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    platform: varchar("platform", { length: 16 }).notNull(),
    appRole: userRoleEnum("app_role").notNull(),
    provider: varchar("provider", { length: 16 }).notNull().default("fcm"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("idx_device_push_tokens_user").on(table.userId)]
);

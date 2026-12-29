import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar
} from "drizzle-orm/pg-core";
import { users } from "./identity.js";

export const promoCodes = pgTable(
  "promo_codes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: varchar("code", { length: 32 }).notNull().unique(),
    description: varchar("description", { length: 180 }),
    discountType: varchar("discount_type", { length: 16 }).notNull().default("PERCENT"),
    discountValue: integer("discount_value").notNull(),
    maxDiscountKobo: integer("max_discount_kobo"),
    maxUses: integer("max_uses"),
    usedCount: integer("used_count").notNull().default(0),
    audience: varchar("audience", { length: 24 }).notNull().default("ALL"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null"
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("idx_promo_codes_active").on(table.isActive, table.createdAt)]
);

export const broadcastCampaigns = pgTable(
  "broadcast_campaigns",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: varchar("title", { length: 140 }).notNull(),
    body: text("body").notNull(),
    channels: jsonb("channels").$type<string[]>().notNull().default(["PUSH"]),
    audience: varchar("audience", { length: 32 }).notNull().default("ALL"),
    targetCount: integer("target_count").notNull().default(0),
    pushSent: integer("push_sent").notNull().default(0),
    pushFailed: integer("push_failed").notNull().default(0),
    emailSent: integer("email_sent").notNull().default(0),
    emailFailed: integer("email_failed").notNull().default(0),
    sentByUserId: uuid("sent_by_user_id").references(() => users.id, {
      onDelete: "set null"
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index("idx_broadcast_campaigns_created").on(table.createdAt)]
);

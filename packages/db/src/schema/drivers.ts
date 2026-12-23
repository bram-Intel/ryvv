import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar
} from "drizzle-orm/pg-core";
import { documentStatusEnum, driverStatusEnum } from "./enums.js";
import { users } from "./identity.js";
import { serviceZones, vehicleCategories } from "./zones.js";

export const driverProfiles = pgTable(
  "driver_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    zoneId: uuid("zone_id")
      .notNull()
      .references(() => serviceZones.id),
    status: driverStatusEnum("status").notNull().default("PENDING_KYC"),
    ratingAvg: numeric("rating_avg", { precision: 3, scale: 2 }).notNull().default("5.00"),
    ratingCount: integer("rating_count").notNull().default(0),
    acceptanceRate: numeric("acceptance_rate", { precision: 4, scale: 3 })
      .notNull()
      .default("1.000"),
    completedTripsCount: integer("completed_trips_count").notNull().default(0),
    /** Optional reduced commission in bps for high-performing loyalty drivers */
    loyaltyCommissionBps: integer("loyalty_commission_bps"),
    loyaltyLabel: varchar("loyalty_label", { length: 80 }),
    isOnline: boolean("is_online").notNull().default(false),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    suspensionReason: text("suspension_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_driver_profiles_zone_status_online").on(table.zoneId, table.status, table.isOnline)
  ]
);

export const vehicles = pgTable(
  "vehicles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    driverId: uuid("driver_id")
      .notNull()
      .references(() => driverProfiles.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => vehicleCategories.id),
    make: varchar("make", { length: 64 }).notNull(),
    model: varchar("model", { length: 64 }).notNull(),
    year: integer("year").notNull(),
    color: varchar("color", { length: 32 }).notNull(),
    plateNumber: varchar("plate_number", { length: 24 }).notNull().unique(),
    engineCc: integer("engine_cc"),
    isPrimary: boolean("is_primary").notNull().default(true),
    isVerified: boolean("is_verified").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_vehicles_driver").on(table.driverId)
  ]
);

export const driverDocuments = pgTable(
  "driver_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    driverId: uuid("driver_id")
      .notNull()
      .references(() => driverProfiles.id, { onDelete: "cascade" }),
    docType: varchar("doc_type", { length: 64 }).notNull(),
    docNumber: varchar("doc_number", { length: 120 }),
    storageKey: text("storage_key").notNull(),
    status: documentStatusEnum("status").notNull().default("PENDING"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    rejectionReason: text("rejection_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_driver_documents_driver").on(table.driverId),
    index("idx_driver_documents_expires_at").on(table.expiresAt, table.status)
  ]
);

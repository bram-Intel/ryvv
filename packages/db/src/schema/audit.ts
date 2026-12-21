import {
  doublePrecision,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar
} from "drizzle-orm/pg-core";
import { incidentSeverityEnum, incidentStatusEnum, userRoleEnum } from "./enums.js";
import { users } from "./identity.js";
import { trips } from "./rides.js";

/** Immutable audit trail for administrative, compliance, and financial actions */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: uuid("actor_user_id").references(() => users.id),
    actorRole: userRoleEnum("actor_role"),
    action: varchar("action", { length: 128 }).notNull(),
    resourceType: varchar("resource_type", { length: 64 }).notNull(),
    resourceId: varchar("resource_id", { length: 128 }),
    beforeState: jsonb("before_state"),
    afterState: jsonb("after_state"),
    ipAddress: varchar("ip_address", { length: 64 }),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_audit_logs_actor_created").on(table.actorUserId, table.createdAt),
    index("idx_audit_logs_resource").on(table.resourceType, table.resourceId)
  ]
);

/** SOS panic events, safety complaints & fare disputes */
export const incidents = pgTable(
  "incidents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tripId: uuid("trip_id").references(() => trips.id),
    reporterUserId: uuid("reporter_user_id")
      .notNull()
      .references(() => users.id),
    severity: incidentSeverityEnum("severity").notNull().default("MEDIUM"),
    category: varchar("category", { length: 64 }).notNull(),
    description: text("description").notNull(),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    status: incidentStatusEnum("status").notNull().default("OPEN"),
    resolvedByUserId: uuid("resolved_by_user_id").references(() => users.id),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_incidents_status_severity").on(table.status, table.severity, table.createdAt)
  ]
);

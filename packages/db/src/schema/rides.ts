import {
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar
} from "drizzle-orm/pg-core";
import {
  offerStatusEnum,
  paymentMethodEnum,
  resolvedPricingModeEnum,
  serviceTypeEnum,
  tripStatusEnum,
  userRoleEnum
} from "./enums.js";
import { users } from "./identity.js";
import { driverProfiles } from "./drivers.js";
import { serviceZones, vehicleCategories } from "./zones.js";

export const trips = pgTable(
  "trips",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    idempotencyKey: uuid("idempotency_key").notNull().unique(),
    serviceType: serviceTypeEnum("service_type").notNull().default("RIDE"),
    zoneId: uuid("zone_id")
      .notNull()
      .references(() => serviceZones.id),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => vehicleCategories.id),
    riderId: uuid("rider_id")
      .notNull()
      .references(() => users.id),
    driverId: uuid("driver_id").references(() => driverProfiles.id),
    status: tripStatusEnum("status").notNull().default("REQUESTED"),
    /** Optimistic concurrency control version to prevent race conditions */
    version: integer("version").notNull().default(1),
    pricingMode: resolvedPricingModeEnum("pricing_mode").notNull(),
    paymentMethod: paymentMethodEnum("payment_method").notNull().default("CASH"),
    pickupLat: doublePrecision("pickup_lat").notNull(),
    pickupLng: doublePrecision("pickup_lng").notNull(),
    pickupAddress: varchar("pickup_address", { length: 255 }).notNull(),
    dropoffLat: doublePrecision("dropoff_lat").notNull(),
    dropoffLng: doublePrecision("dropoff_lng").notNull(),
    dropoffAddress: varchar("dropoff_address", { length: 255 }).notNull(),
    estimatedDistanceM: integer("estimated_distance_m").notNull(),
    estimatedDurationS: integer("estimated_duration_s").notNull(),
    recommendedFareKobo: integer("recommended_fare_kobo").notNull(),
    proposedFareKobo: integer("proposed_fare_kobo").notNull(),
    agreedFareKobo: integer("agreed_fare_kobo"),
    finalFareKobo: integer("final_fare_kobo"),
    /** Immutable snapshot of commission rate applied when this trip settled (prevents retroactive changes) */
    appliedCommissionBps: integer("applied_commission_bps"),
    appliedCommissionSource: varchar("applied_commission_source", { length: 32 }),
    platformCommissionKobo: integer("platform_commission_kobo"),
    stateLevyKobo: integer("state_levy_kobo"),
    /** Transparent digital payment booking fee charged to rider (never deducted from driver net) */
    riderBookingFeeKobo: integer("rider_booking_fee_kobo").notNull().default(0),
    driverNetKobo: integer("driver_net_kobo"),
    pickupPin: varchar("pickup_pin", { length: 6 }),
    notes: text("notes"),
    cancellationReason: text("cancellation_reason"),
    cancelledByRole: userRoleEnum("cancelled_by_role"),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    arrivedAt: timestamp("arrived_at", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    riderHiddenAt: timestamp("rider_hidden_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_trips_rider_status").on(table.riderId, table.status),
    index("idx_trips_driver_status").on(table.driverId, table.status),
    index("idx_trips_zone_status_created").on(table.zoneId, table.status, table.createdAt)
  ]
);

export const tripOffers = pgTable(
  "trip_offers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    idempotencyKey: uuid("idempotency_key").notNull().unique(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    driverId: uuid("driver_id")
      .notNull()
      .references(() => driverProfiles.id),
    offeredFareKobo: integer("offered_fare_kobo").notNull(),
    etaSeconds: integer("eta_seconds").notNull(),
    status: offerStatusEnum("status").notNull().default("PENDING"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_trip_offers_trip_status").on(table.tripId, table.status),
    index("idx_trip_offers_expires").on(table.expiresAt, table.status)
  ]
);

export const tripEvents = pgTable(
  "trip_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    fromStatus: tripStatusEnum("from_status"),
    toStatus: tripStatusEnum("to_status").notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id),
    actorRole: userRoleEnum("actor_role"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_trip_events_trip_created").on(table.tripId, table.createdAt)
  ]
);

export const tripRatings = pgTable(
  "trip_ratings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    raterUserId: uuid("rater_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ratedUserId: uuid("rated_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    raterRole: userRoleEnum("rater_role").notNull(),
    stars: integer("stars").notNull(),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("uq_trip_ratings_trip_rater").on(table.tripId, table.raterUserId),
    index("idx_trip_ratings_rated_created").on(table.ratedUserId, table.createdAt)
  ]
);

export const tripMessages = pgTable(
  "trip_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    senderUserId: uuid("sender_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    senderRole: userRoleEnum("sender_role").notNull(),
    messageType: varchar("message_type", { length: 24 }).notNull().default("TEXT"),
    body: varchar("body", { length: 500 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_trip_messages_trip_created").on(table.tripId, table.createdAt)
  ]
);

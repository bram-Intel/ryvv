import {
  boolean,
  customType,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar
} from "drizzle-orm/pg-core";
import { pricingModeEnum, resolvedPricingModeEnum, serviceTypeEnum } from "./enums.js";

/** Custom PostGIS Polygon geometry column (SRID 4326 / WGS84) */
const geometryPolygon = customType<{ data: string; driverData: string }>({
  dataType() {
    return "geometry(Polygon, 4326)";
  }
});

export const serviceZones = pgTable("service_zones", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: varchar("slug", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  stateCode: varchar("state_code", { length: 16 }).notNull(),
  countryCode: varchar("country_code", { length: 4 }).notNull().default("NG"),
  currency: varchar("currency", { length: 8 }).notNull().default("NGN"),
  /** Admin-toggleable live: FIXED | BIDDING | HYBRID */
  pricingMode: pricingModeEnum("pricing_mode").notNull().default("BIDDING"),
  boundaryGeojson: jsonb("boundary_geojson").notNull(),
  boundaryGeom: geometryPolygon("boundary_geom").notNull(),
  /** Flat regulatory trip levy in kobo (e.g., Lagos ₦20 = 2000) */
  stateLevyKobo: integer("state_levy_kobo").notNull().default(0),
  /** Transparent rider booking fee in kobo on Paystack digital rides (protects commission margin; ₦150 = 15000) */
  digitalBookingFeeKobo: integer("digital_booking_fee_kobo").notNull().default(15_000),
  /** Max cash commission debt before driver dispatch pauses (kobo) */
  driverDebtCeilingKobo: integer("driver_debt_ceiling_kobo").notNull().default(1_000_000),
  /** Dynamic KYC document checklist required for drivers in this state */
  requiredKycDocs: jsonb("required_kyc_docs").$type<string[]>().notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const vehicleCategories = pgTable(
  "vehicle_categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    zoneId: uuid("zone_id")
      .notNull()
      .references(() => serviceZones.id, { onDelete: "cascade" }),
    serviceType: serviceTypeEnum("service_type").notNull().default("RIDE"),
    code: varchar("code", { length: 32 }).notNull(),
    name: varchar("name", { length: 80 }).notNull(),
    /** Optional category override when zone pricingMode is HYBRID */
    pricingModeOverride: resolvedPricingModeEnum("pricing_mode_override"),
    baseFareKobo: integer("base_fare_kobo").notNull(),
    perKmKobo: integer("per_km_kobo").notNull(),
    perMinuteKobo: integer("per_minute_kobo").notNull(),
    minFareKobo: integer("min_fare_kobo").notNull(),
    commissionBps: integer("commission_bps").notNull().default(1_500),
    /** Optional time-bound promotional/introductory commission rate in bps (e.g., 500 = 5%, 800 = 8%) */
    promoCommissionBps: integer("promo_commission_bps"),
    promoLabel: varchar("promo_label", { length: 80 }),
    promoStartsAt: timestamp("promo_starts_at", { withTimezone: true }),
    promoEndsAt: timestamp("promo_ends_at", { withTimezone: true }),
    minBidRatioBps: integer("min_bid_ratio_bps").notNull().default(7_500),
    surgeBps: integer("surge_bps").notNull().default(10_000),
    seatCapacity: integer("seat_capacity").notNull().default(4),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("uq_vehicle_categories_zone_service_code").on(
      table.zoneId,
      table.serviceType,
      table.code
    )
  ]
);

/** Local Lagos & Abuja landmark cache to drastically cut Google Places API bills */
export const cachedPlaces = pgTable(
  "cached_places",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    zoneId: uuid("zone_id")
      .notNull()
      .references(() => serviceZones.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 180 }).notNull(),
    address: varchar("address", { length: 255 }).notNull(),
    placeId: varchar("place_id", { length: 128 }).unique(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    hitCount: integer("hit_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_cached_places_zone").on(table.zoneId)
  ]
);

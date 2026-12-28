import { z } from "zod";
import { PAYMENT_METHODS, PRICING_MODES, SERVICE_TYPES } from "../constants/enums.js";
import { TRIP_STATUSES } from "../fsm/trip-fsm.js";
import { ABSOLUTE_MAX_FARE_KOBO } from "../pricing/fare-calculator.js";

export const geoPointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180)
});

export const locationAnchorSchema = geoPointSchema.extend({
  address: z.string().min(2).max(255),
  placeId: z.string().max(128).optional()
});

export const createTripRequestSchema = z.object({
  idempotencyKey: z.string().uuid(),
  serviceType: z.enum(SERVICE_TYPES).default("RIDE"),
  vehicleCategoryId: z.string().uuid(),
  pickup: locationAnchorSchema,
  dropoff: locationAnchorSchema,
  paymentMethod: z.enum(PAYMENT_METHODS).default("CASH"),
  /** Required when zone/category pricing mode resolves to BIDDING */
  proposedFareKobo: z.number().int().positive().max(ABSOLUTE_MAX_FARE_KOBO).optional(),
  notes: z.string().max(240).optional()
});

export type CreateTripRequestInput = z.infer<typeof createTripRequestSchema>;

export const submitDriverOfferSchema = z.object({
  idempotencyKey: z.string().uuid(),
  tripId: z.string().uuid(),
  offeredFareKobo: z.number().int().positive().max(ABSOLUTE_MAX_FARE_KOBO),
  etaSeconds: z.number().int().min(30).max(7_200)
});

export type SubmitDriverOfferInput = z.infer<typeof submitDriverOfferSchema>;

export const acceptTripOfferSchema = z.object({
  idempotencyKey: z.string().uuid(),
  tripId: z.string().uuid(),
  offerId: z.string().uuid()
});

export type AcceptTripOfferInput = z.infer<typeof acceptTripOfferSchema>;

export const driverLocationPingSchema = geoPointSchema.extend({
  heading: z.number().min(0).max(360).optional(),
  speedMps: z.number().min(0).max(100).optional(),
  accuracyMeters: z.number().min(0).max(500).optional(),
  timestampMs: z.number().int().positive()
});

export type DriverLocationPing = z.infer<typeof driverLocationPingSchema>;

export const updateZonePricingModeSchema = z.object({
  zoneId: z.string().uuid(),
  pricingMode: z.enum(PRICING_MODES)
});

export type UpdateZonePricingModeInput = z.infer<typeof updateZonePricingModeSchema>;

export const tripStatusEnumSchema = z.enum(TRIP_STATUSES);

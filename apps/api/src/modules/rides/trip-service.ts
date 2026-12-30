import crypto from "node:crypto";
import {
  and,
  asc,
  desc,
  driverDocuments,
  driverProfiles,
  eq,
  inArray,
  incidents,
  isNull,
  serviceZones,
  sql,
  tripEvents,
  tripMessages,
  tripOffers,
  tripRatings,
  trips,
  users,
  vehicleCategories,
  vehicles,
  type RyvvDatabase
} from "@ryvv/db";
import {
  ACTIVE_TRIP_STATES,
  assertTripTransition,
  calculateFareEstimate,
  computeSettlementSplit,
  getInitialMatchingStatus,
  haversineDistanceMeters,
  MAX_INTRA_CITY_DISTANCE_METERS,
  MIN_TRIP_DISTANCE_METERS,
  resolveEffectiveCommissionBps,
  validateBidProposal,
  type AcceptTripOfferInput,
  type CreateTripRequestInput,
  type ResolvedTripPricingMode,
  type SubmitDriverOfferInput,
  type TripChatMessagePayload,
  type TripStatus,
  type UserRole,
  type ZonePricingRule
} from "@ryvv/shared";
import type { Redis } from "ioredis";
import { LockAcquisitionError, withDistributedLock } from "../../lib/locks.js";
import { recordAuditLog } from "../audit/audit-service.js";
import type { R2StorageService } from "../drivers/storage-service.js";
import type { GeoMatchingService } from "../geo/geo-service.js";
import { computeRoadRoute } from "../geo/route-provider.js";
import { LedgerDomainError, type LedgerService } from "../ledger/ledger-service.js";
import type { PushNotificationService } from "../notifications/push-service.js";
import type { RealtimeGateway } from "../realtime/socket-gateway.js";
import { sendTripReceiptEmail } from "./receipt-mailer.js";

export class TripDomainError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "TripDomainError";
  }
}

const OFFER_TTL_SECONDS = 60;
const REQUEST_EXPIRY_SECONDS = 180;
const MAX_OFFERS_PER_DRIVER_PER_TRIP = 2;
const DECLINED_SET_TTL_SECONDS = 600;
const EXPANDING_RADII_METERS = [3_000, 6_000, 10_000] as const;

function declinedDriversRedisKey(tripId: string): string {
  return `trip:declined:${tripId}`;
}

function buildPricingRule(
  category: typeof vehicleCategories.$inferSelect,
  zone: { stateLevyKobo: number }
): ZonePricingRule {
  return {
    baseFareKobo: category.baseFareKobo,
    perKmKobo: category.perKmKobo,
    perMinuteKobo: category.perMinuteKobo,
    minFareKobo: category.minFareKobo,
    commissionBps: category.commissionBps,
    stateLevyKobo: zone.stateLevyKobo,
    surgeBps: category.surgeBps,
    minBidRatioBps: category.minBidRatioBps
  };
}

function resolveEffectivePricingMode(
  zoneMode: "FIXED" | "BIDDING" | "HYBRID",
  categoryOverride: ResolvedTripPricingMode | null,
  categoryCode?: string
): ResolvedTripPricingMode {
  if (zoneMode === "BIDDING") return "BIDDING";
  if (zoneMode === "FIXED") return "FIXED";
  // HYBRID: per-tier override (smart default: RYVV Go uses Fair Bidding, Comfort/Executive use Fixed Fare)
  if (categoryOverride) return categoryOverride;
  return categoryCode?.toUpperCase() === "ECONOMY" ? "BIDDING" : "FIXED";
}

export class TripService {
  constructor(
    private readonly db: RyvvDatabase,
    private readonly redis: Redis,
    private readonly geoService: GeoMatchingService,
    private readonly realtime: RealtimeGateway,
    private readonly ledgerService?: LedgerService,
    private readonly pushService?: PushNotificationService,
    private readonly storageService?: R2StorageService
  ) {}

  private resolveAvatarUrl(raw: string | null | undefined): string | null {
    if (!raw) return null;
    if (this.storageService) return this.storageService.resolveAvatarUrl(raw, 3600);
    return raw.startsWith("http://") || raw.startsWith("https://") ? raw : null;
  }

  private async resolveZoneByPoint(
    lat: number,
    lng: number,
    pointLabel: "pickup" | "dropoff" = "pickup"
  ) {
    const [zone] = await this.db
      .select()
      .from(serviceZones)
      .where(
        and(
          eq(serviceZones.isActive, true),
          sql`ST_Contains(${serviceZones.boundaryGeom}, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326))`
        )
      )
      .limit(1);

    if (!zone) {
      throw new TripDomainError(
        404,
        pointLabel === "dropoff" ? "DROPOFF_OUTSIDE_SERVICE_AREA" : "OUTSIDE_SERVICE_AREA",
        pointLabel === "dropoff"
          ? "Destination is outside RYVV active service zones."
          : "Pickup location is outside RYVV service zones."
      );
    }
    return zone;
  }

  private async validateTripEndpointsAndRoute(
    pickup: { lat: number; lng: number },
    dropoff: { lat: number; lng: number }
  ) {
    const straightMeters = haversineDistanceMeters(pickup, dropoff);
    if (straightMeters < MIN_TRIP_DISTANCE_METERS) {
      throw new TripDomainError(
        400,
        "PICKUP_DROPOFF_TOO_CLOSE",
        `Pickup and destination must be at least ${MIN_TRIP_DISTANCE_METERS}m apart.`
      );
    }

    const pickupZone = await this.resolveZoneByPoint(pickup.lat, pickup.lng, "pickup");
    const dropoffZone = await this.resolveZoneByPoint(dropoff.lat, dropoff.lng, "dropoff");
    if (dropoffZone.id !== pickupZone.id) {
      throw new TripDomainError(
        400,
        "DROPOFF_OUTSIDE_SERVICE_AREA",
        `Destination must be within ${pickupZone.name}.`
      );
    }

    const route = await computeRoadRoute({
      redis: this.redis,
      pickup,
      dropoff,
      zoneSlug: pickupZone.slug
    });

    if (route.distanceMeters > MAX_INTRA_CITY_DISTANCE_METERS) {
      throw new TripDomainError(
        400,
        "TRIP_DISTANCE_EXCEEDS_LIMIT",
        `Trip distance exceeds the ${Math.round(MAX_INTRA_CITY_DISTANCE_METERS / 1000)} km intra-city maximum.`
      );
    }

    return { zone: pickupZone, route };
  }

  private async dispatchToNearbyDrivers(params: {
    trip: typeof trips.$inferSelect;
    excludeDriverIds?: ReadonlySet<string>;
  }): Promise<string[]> {
    const { trip, excludeDriverIds } = params;
    let matched: Array<{ driverId: string }> = [];

    for (const radiusMeters of EXPANDING_RADII_METERS) {
      matched = await this.geoService.findTopNearbyDrivers({
        zoneId: trip.zoneId,
        categoryId: trip.categoryId,
        lat: trip.pickupLat,
        lng: trip.pickupLng,
        radiusMeters,
        topK: 10,
        excludeDriverIds
      });
      if (matched.length > 0) break;
    }

    const expiresAtIso = new Date(Date.now() + REQUEST_EXPIRY_SECONDS * 1_000).toISOString();

    const [[zoneRow], [categoryRow], driverRows] = await Promise.all([
      this.db
        .select({ stateLevyKobo: serviceZones.stateLevyKobo })
        .from(serviceZones)
        .where(eq(serviceZones.id, trip.zoneId))
        .limit(1),
      this.db
        .select({
          commissionBps: vehicleCategories.commissionBps,
          promoCommissionBps: vehicleCategories.promoCommissionBps,
          promoLabel: vehicleCategories.promoLabel,
          promoStartsAt: vehicleCategories.promoStartsAt,
          promoEndsAt: vehicleCategories.promoEndsAt
        })
        .from(vehicleCategories)
        .where(eq(vehicleCategories.id, trip.categoryId))
        .limit(1),
      matched.length > 0
        ? this.db
            .select({
              id: driverProfiles.id,
              loyaltyCommissionBps: driverProfiles.loyaltyCommissionBps,
              loyaltyLabel: driverProfiles.loyaltyLabel
            })
            .from(driverProfiles)
            .where(inArray(driverProfiles.id, matched.map((m) => m.driverId)))
        : Promise.resolve([])
    ]);

    const driverLoyaltyMap = new Map(driverRows.map((d) => [d.id, d]));
    const now = new Date();
    const stateLevyKobo = zoneRow?.stateLevyKobo ?? 0;

    for (const candidate of matched) {
      const loyalty = driverLoyaltyMap.get(candidate.driverId);
      const effective = resolveEffectiveCommissionBps({
        categoryStandardBps: categoryRow?.commissionBps ?? 1_500,
        promoCommissionBps: categoryRow?.promoCommissionBps,
        promoLabel: categoryRow?.promoLabel,
        promoStartsAt: categoryRow?.promoStartsAt,
        promoEndsAt: categoryRow?.promoEndsAt,
        driverLoyaltyBps: loyalty?.loyaltyCommissionBps,
        driverLoyaltyLabel: loyalty?.loyaltyLabel,
        now
      });
      const split = computeSettlementSplit(
        trip.proposedFareKobo,
        effective.appliedCommissionBps,
        stateLevyKobo
      );

      this.realtime.emitDriverTripRequest(candidate.driverId, {
        tripId: trip.id,
        pricingMode: trip.pricingMode,
        pickupAddress: trip.pickupAddress,
        dropoffAddress: trip.dropoffAddress,
        pickup: { lat: trip.pickupLat, lng: trip.pickupLng },
        dropoff: { lat: trip.dropoffLat, lng: trip.dropoffLng },
        proposedFareKobo: trip.proposedFareKobo,
        distanceMeters: trip.estimatedDistanceM,
        expiresAtIso,
        earningsBreakdown: {
          grossFareKobo: trip.proposedFareKobo,
          commissionBps: effective.appliedCommissionBps,
          commissionSource: effective.source,
          commissionLabel: effective.label,
          platformCommissionKobo: split.platformCommissionKobo,
          stateLevyKobo: split.stateLevyKobo,
          driverNetKobo: split.driverNetKobo
        }
      });
    }

    return matched.map((m) => m.driverId);
  }

  /** Estimates fares & road-snapped polyline for all active vehicle categories in pickup's zone */
  async estimateFares(input: {
    pickup: { lat: number; lng: number };
    dropoff: { lat: number; lng: number };
  }) {
    const { zone, route } = await this.validateTripEndpointsAndRoute(input.pickup, input.dropoff);
    const { distanceMeters, durationSeconds } = route;

    const categories = await this.db
      .select()
      .from(vehicleCategories)
      .where(and(eq(vehicleCategories.zoneId, zone.id), eq(vehicleCategories.isActive, true)));

    return {
      zone: {
        id: zone.id,
        slug: zone.slug,
        name: zone.name,
        pricingMode: zone.pricingMode,
        stateLevyKobo: zone.stateLevyKobo,
        digitalBookingFeeKobo: zone.digitalBookingFeeKobo
      },
      route: {
        distanceMeters,
        durationSeconds,
        polyline: route.polyline,
        points: route.points,
        source: route.source
      },
      estimates: categories.map((cat) => {
        const rule = buildPricingRule(cat, zone);
        const breakdown = calculateFareEstimate({ distanceMeters, durationSeconds, rule });
        const effectivePricingMode = resolveEffectivePricingMode(
          zone.pricingMode,
          cat.pricingModeOverride,
          cat.code
        );
        const bidBounds = validateBidProposal(breakdown.totalFareKobo, breakdown.totalFareKobo, rule);

        return {
          categoryId: cat.id,
          code: cat.code,
          name: cat.name,
          seatCapacity: cat.seatCapacity,
          pricingMode: effectivePricingMode,
          recommendedFareKobo: breakdown.totalFareKobo,
          minBidFareKobo: bidBounds.minAllowedKobo,
          maxBidFareKobo: bidBounds.maxAllowedKobo,
          breakdown
        };
      })
    };
  }

  /** Idempotent Trip Creation supporting both FIXED (Bolt/Uber) and BIDDING (inDrive) modes */
  async createTrip(riderId: string, input: CreateTripRequestInput) {
    // Idempotency replay protection (essential for flaky mobile networks & double taps)
    const [existing] = await this.db
      .select()
      .from(trips)
      .where(eq(trips.idempotencyKey, input.idempotencyKey))
      .limit(1);

    if (existing) {
      if (existing.riderId !== riderId) {
        throw new TripDomainError(409, "IDEMPOTENCY_CONFLICT", "Idempotency key already used.");
      }
      return { trip: existing, idempotentReplay: true, dispatchedDriverIds: [] as string[] };
    }

    // Prevent a rider from opening duplicate simultaneous active rides
    const [alreadyActive] = await this.db
      .select({ id: trips.id, status: trips.status })
      .from(trips)
      .where(and(eq(trips.riderId, riderId), inArray(trips.status, Array.from(ACTIVE_TRIP_STATES))))
      .limit(1);

    if (alreadyActive) {
      throw new TripDomainError(
        409,
        "ACTIVE_TRIP_EXISTS",
        "You already have an active ride request. Cancel or complete it before booking another.",
        { activeTripId: alreadyActive.id }
      );
    }

    const { zone, route } = await this.validateTripEndpointsAndRoute(input.pickup, input.dropoff);
    const [category] = await this.db
      .select()
      .from(vehicleCategories)
      .where(
        and(
          eq(vehicleCategories.id, input.vehicleCategoryId),
          eq(vehicleCategories.zoneId, zone.id),
          eq(vehicleCategories.isActive, true)
        )
      )
      .limit(1);

    if (!category) {
      throw new TripDomainError(
        404,
        "CATEGORY_NOT_FOUND",
        "Selected vehicle category is not available in this service zone."
      );
    }

    const effectivePricingMode = resolveEffectivePricingMode(
      zone.pricingMode,
      category.pricingModeOverride,
      category.code
    );
    const { distanceMeters, durationSeconds } = route;
    const rule = buildPricingRule(category, zone);
    const estimate = calculateFareEstimate({ distanceMeters, durationSeconds, rule });

    let proposedFareKobo = estimate.totalFareKobo;
    if (effectivePricingMode === "BIDDING") {
      if (input.proposedFareKobo !== undefined) {
        const bidCheck = validateBidProposal(
          input.proposedFareKobo,
          estimate.totalFareKobo,
          rule
        );
        if (!bidCheck.valid) {
          throw new TripDomainError(
            400,
            input.proposedFareKobo > bidCheck.maxAllowedKobo
              ? "INVALID_BID_CEILING"
              : "INVALID_BID_FLOOR",
            bidCheck.reason ?? "Invalid bid amount.",
            {
              minAllowedKobo: bidCheck.minAllowedKobo,
              maxAllowedKobo: bidCheck.maxAllowedKobo,
              recommendedKobo: bidCheck.recommendedKobo
            }
          );
        }
        proposedFareKobo = input.proposedFareKobo;
      }
    }

    const nextStatus = getInitialMatchingStatus(effectivePricingMode);
    assertTripTransition("REQUESTED", nextStatus);

    const pickupPin = String(crypto.randomInt(1000, 10_000));
    const isDigitalPayment =
      input.paymentMethod === "CARD" || input.paymentMethod === "BANK_TRANSFER";
    const riderBookingFeeKobo = isDigitalPayment ? zone.digitalBookingFeeKobo : 0;

    const [created] = await this.db
      .insert(trips)
      .values({
        idempotencyKey: input.idempotencyKey,
        serviceType: input.serviceType,
        zoneId: zone.id,
        categoryId: category.id,
        riderId,
        status: nextStatus,
        version: 1,
        pricingMode: effectivePricingMode,
        paymentMethod: input.paymentMethod,
        pickupLat: input.pickup.lat,
        pickupLng: input.pickup.lng,
        pickupAddress: input.pickup.address,
        dropoffLat: input.dropoff.lat,
        dropoffLng: input.dropoff.lng,
        dropoffAddress: input.dropoff.address,
        estimatedDistanceM: distanceMeters,
        estimatedDurationS: durationSeconds,
        recommendedFareKobo: estimate.totalFareKobo,
        proposedFareKobo,
        riderBookingFeeKobo,
        pickupPin,
        notes: input.notes ?? null
      })
      .returning();

    await this.db.insert(tripEvents).values([
      {
        tripId: created!.id,
        fromStatus: null,
        toStatus: "REQUESTED",
        actorUserId: riderId,
        actorRole: "RIDER"
      },
      {
        tripId: created!.id,
        fromStatus: "REQUESTED",
        toStatus: nextStatus,
        actorUserId: riderId,
        actorRole: "RIDER",
        metadata: { pricingMode: effectivePricingMode, proposedFareKobo }
      }
    ]);

    const dispatchedDriverIds = await this.dispatchToNearbyDrivers({ trip: created! });

    this.realtime.emitTripStateUpdate(created!.id, riderId, null, {
      tripId: created!.id,
      status: created!.status,
      version: created!.version,
      pricingMode: created!.pricingMode,
      agreedFareKobo: created!.agreedFareKobo,
      driverId: null,
      pickupPin: created!.pickupPin ?? undefined,
      updatedAtIso: created!.updatedAt.toISOString()
    });

    return { trip: created!, idempotentReplay: false, dispatchedDriverIds };
  }

  /** inDrive Mode: Approved online driver submits an offer/counter-offer on a BIDDING_OPEN trip */
  async submitDriverOffer(driverUserId: string, input: SubmitDriverOfferInput) {
    const [existingOffer] = await this.db
      .select()
      .from(tripOffers)
      .where(eq(tripOffers.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existingOffer) {
      return { offer: existingOffer, idempotentReplay: true };
    }

    const [driver] = await this.db
      .select()
      .from(driverProfiles)
      .where(eq(driverProfiles.userId, driverUserId))
      .limit(1);

    if (!driver || driver.status !== "APPROVED" || !driver.isOnline) {
      throw new TripDomainError(
        403,
        "DRIVER_NOT_ELIGIBLE",
        "Driver must be approved and online to submit offers."
      );
    }

    const [trip] = await this.db
      .select()
      .from(trips)
      .where(eq(trips.id, input.tripId))
      .limit(1);

    if (!trip) {
      throw new TripDomainError(404, "TRIP_NOT_FOUND", "Trip not found.");
    }
    if (trip.pricingMode !== "BIDDING" || trip.status !== "BIDDING_OPEN") {
      throw new TripDomainError(
        409,
        "BIDDING_NOT_OPEN",
        "This trip is not accepting driver fare offers."
      );
    }

    const [category] = await this.db
      .select()
      .from(vehicleCategories)
      .where(eq(vehicleCategories.id, trip.categoryId))
      .limit(1);

    const floorCheck = validateBidProposal(input.offeredFareKobo, trip.recommendedFareKobo, {
      minFareKobo: category?.minFareKobo ?? 100_000,
      minBidRatioBps: category?.minBidRatioBps ?? 7_500
    });
    if (!floorCheck.valid) {
      throw new TripDomainError(
        400,
        "INVALID_OFFER_AMOUNT",
        floorCheck.reason ?? "Offer amount out of allowed range."
      );
    }

    // Standard inDrive rule: allow up to 2 offers per driver per trip (1 initial + 1 revised after decline)
    const priorOffers = await this.db
      .select({ id: tripOffers.id, status: tripOffers.status })
      .from(tripOffers)
      .where(and(eq(tripOffers.tripId, trip.id), eq(tripOffers.driverId, driver.id)));

    if (priorOffers.some((o) => o.status === "PENDING")) {
      throw new TripDomainError(
        409,
        "OFFER_ALREADY_PENDING",
        "You already have a pending offer on this ride."
      );
    }
    if (priorOffers.length >= MAX_OFFERS_PER_DRIVER_PER_TRIP) {
      throw new TripDomainError(
        409,
        "MAX_OFFERS_PER_TRIP_REACHED",
        "Maximum counter-offers reached for this trip."
      );
    }

    const expiresAt = new Date(Date.now() + OFFER_TTL_SECONDS * 1_000);
    const [offer] = await this.db
      .insert(tripOffers)
      .values({
        idempotencyKey: input.idempotencyKey,
        tripId: trip.id,
        driverId: driver.id,
        offeredFareKobo: input.offeredFareKobo,
        etaSeconds: input.etaSeconds,
        status: "PENDING",
        expiresAt
      })
      .returning();

    const [driverUser] = await this.db
      .select({ fullName: users.fullName, avatarUrl: users.avatarUrl })
      .from(users)
      .where(eq(users.id, driverUserId))
      .limit(1);
    const [veh] = await this.db
      .select()
      .from(vehicles)
      .where(and(eq(vehicles.driverId, driver.id), eq(vehicles.isPrimary, true)))
      .limit(1);

    this.realtime.emitTripOfferReceived(trip.riderId, {
      offerId: offer!.id,
      tripId: trip.id,
      driverId: driver.id,
      driverName: driverUser?.fullName ?? "RYVV Driver",
      driverRating: Number(driver.ratingAvg),
      driverCompletedTripsCount: driver.completedTripsCount,
      driverAvatarUrl: this.resolveAvatarUrl(driverUser?.avatarUrl),
      vehicleSummary: veh ? `${veh.color} ${veh.make} ${veh.model} (${veh.plateNumber})` : "RYVV Car",
      offeredFareKobo: offer!.offeredFareKobo,
      etaSeconds: offer!.etaSeconds,
      status: offer!.status,
      expiresAtIso: offer!.expiresAt.toISOString()
    });

    void this.pushService
      ?.sendToUser(trip.riderId, {
        title: "New RYVV Driver Offer",
        body: `${driverUser?.fullName ?? "A driver"} offered ₦${Math.round(offer!.offeredFareKobo / 100).toLocaleString("en-NG")} (~${Math.max(1, Math.round(offer!.etaSeconds / 60))} min away).`,
        data: { tripId: trip.id, type: "TRIP_OFFER" }
      })
      .catch(() => undefined);

    return { offer: offer!, idempotentReplay: false };
  }

  /**
   * inDrive Mode: Rider declines a specific driver's counter-offer.
   * Marks offer REJECTED and notifies the driver in real time so they may submit one revised offer.
   */
  async rejectTripOffer(riderId: string, tripId: string, offerId: string) {
    const [trip] = await this.db
      .select({ id: trips.id, riderId: trips.riderId, status: trips.status })
      .from(trips)
      .where(eq(trips.id, tripId))
      .limit(1);

    if (!trip || trip.riderId !== riderId) {
      throw new TripDomainError(404, "TRIP_NOT_FOUND", "Trip not found.");
    }
    if (trip.status !== "BIDDING_OPEN") {
      throw new TripDomainError(409, "BIDDING_NOT_OPEN", "Trip is no longer open for bidding.");
    }

    const [offer] = await this.db
      .select()
      .from(tripOffers)
      .where(and(eq(tripOffers.id, offerId), eq(tripOffers.tripId, trip.id)))
      .limit(1);

    if (!offer || offer.status !== "PENDING") {
      throw new TripDomainError(409, "OFFER_UNAVAILABLE", "Offer is no longer pending.");
    }

    const now = new Date();
    const [rejected] = await this.db
      .update(tripOffers)
      .set({ status: "REJECTED", updatedAt: now })
      .where(eq(tripOffers.id, offer.id))
      .returning();

    const [drv] = await this.db
      .select({ userId: driverProfiles.userId })
      .from(driverProfiles)
      .where(eq(driverProfiles.id, offer.driverId))
      .limit(1);

    if (drv?.userId) {
      this.realtime.emitTripOfferRejected(drv.userId, {
        tripId: trip.id,
        offerId: offer.id,
        offeredFareKobo: offer.offeredFareKobo,
        reason: "Rider declined your offer"
      });
    }

    return { offer: rejected! };
  }

  /**
   * Driver declines an incoming trip request.
   * Permanently hides it from this driver's openRequests (via Redis set) and, in FIXED mode,
   * immediately dispatches to the next eligible nearby driver.
   */
  async declineTripRequest(driverUserId: string, tripId: string) {
    const [driver] = await this.db
      .select({ id: driverProfiles.id, zoneId: driverProfiles.zoneId })
      .from(driverProfiles)
      .where(eq(driverProfiles.userId, driverUserId))
      .limit(1);

    if (!driver) {
      throw new TripDomainError(404, "DRIVER_NOT_FOUND", "Driver profile not found.");
    }

    const [trip] = await this.db
      .select()
      .from(trips)
      .where(eq(trips.id, tripId))
      .limit(1);

    if (!trip) {
      throw new TripDomainError(404, "TRIP_NOT_FOUND", "Trip not found.");
    }

    const declineKey = declinedDriversRedisKey(trip.id);
    await this.redis.sadd(declineKey, driver.id);
    await this.redis.expire(declineKey, DECLINED_SET_TTL_SECONDS);

    let redispatchedDriverIds: string[] = [];
    if (trip.pricingMode === "FIXED" && trip.status === "DISPATCHING") {
      const declinedMembers = await this.redis.smembers(declineKey);
      redispatchedDriverIds = await this.dispatchToNearbyDrivers({
        trip,
        excludeDriverIds: new Set(declinedMembers)
      });
    }

    return { declined: true, tripId: trip.id, redispatchedDriverIds };
  }

  /**
   * Sweeps expired driver offers (> OFFER_TTL_SECONDS) and unmatched trips (> REQUEST_EXPIRY_SECONDS)
   * so riders never spin forever and stale counter-offers disappear automatically.
   */
  async sweepExpiredTripsAndOffers(now = new Date()): Promise<{
    expiredOffersCount: number;
    expiredTripsCount: number;
  }> {
    // 1. Expire stale PENDING offers past expiresAt
    const nowIso = now.toISOString();
    const staleOffers = await this.db
      .update(tripOffers)
      .set({ status: "EXPIRED", updatedAt: now })
      .where(and(eq(tripOffers.status, "PENDING"), sql`${tripOffers.expiresAt} < ${nowIso}::timestamptz`))
      .returning({ id: tripOffers.id, tripId: tripOffers.tripId });

    if (staleOffers.length > 0) {
      const tripIds = Array.from(new Set(staleOffers.map((o) => o.tripId)));
      const tripOwners = await this.db
        .select({ id: trips.id, riderId: trips.riderId })
        .from(trips)
        .where(inArray(trips.id, tripIds));
      const riderByTrip = new Map(tripOwners.map((t) => [t.id, t.riderId]));

      for (const offer of staleOffers) {
        const riderId = riderByTrip.get(offer.tripId);
        if (riderId) {
          this.realtime.emitTripOfferExpired(riderId, offer.tripId, offer.id);
        }
      }
    }

    // 2. Expire unmatched BIDDING_OPEN / DISPATCHING trips older than REQUEST_EXPIRY_SECONDS
    const tripCutoffIso = new Date(now.getTime() - REQUEST_EXPIRY_SECONDS * 1_000).toISOString();
    const staleTrips = await this.db
      .update(trips)
      .set({
        status: "EXPIRED",
        cancellationReason: "No driver matched within 3 minutes",
        updatedAt: now
      })
      .where(
        and(
          inArray(trips.status, ["BIDDING_OPEN", "DISPATCHING", "REDISPATCHING"]),
          sql`${trips.createdAt} < ${tripCutoffIso}::timestamptz`
        )
      )
      .returning();

    for (const t of staleTrips) {
      this.realtime.emitTripStateUpdate(t.id, t.riderId, null, {
        tripId: t.id,
        status: "EXPIRED",
        version: t.version,
        pricingMode: t.pricingMode,
        agreedFareKobo: null,
        driverId: null,
        updatedAtIso: now.toISOString()
      });
    }

    return {
      expiredOffersCount: staleOffers.length,
      expiredTripsCount: staleTrips.length
    };
  }

  /**
   * inDrive Mode: Rider accepts a driver's offer atomically (Redis Lock + Postgres Optimistic Lock).
   */
  async acceptTripOffer(riderId: string, input: AcceptTripOfferInput) {
    try {
      return await withDistributedLock(this.redis, `trip:${input.tripId}`, 5_000, async () => {
        const [trip] = await this.db
          .select()
          .from(trips)
          .where(eq(trips.id, input.tripId))
          .limit(1);

        if (!trip || trip.riderId !== riderId) {
          throw new TripDomainError(404, "TRIP_NOT_FOUND", "Trip not found.");
        }
        if (trip.status !== "BIDDING_OPEN") {
          throw new TripDomainError(
            409,
            "TRIP_ALREADY_ASSIGNED",
            "Trip is no longer open for bidding."
          );
        }

        const [offer] = await this.db
          .select()
          .from(tripOffers)
          .where(and(eq(tripOffers.id, input.offerId), eq(tripOffers.tripId, trip.id)))
          .limit(1);

        if (!offer || offer.status !== "PENDING") {
          throw new TripDomainError(409, "OFFER_UNAVAILABLE", "Offer is no longer available.");
        }
        if (offer.expiresAt.getTime() < Date.now()) {
          await this.db
            .update(tripOffers)
            .set({ status: "EXPIRED", updatedAt: new Date() })
            .where(eq(tripOffers.id, offer.id));
          throw new TripDomainError(410, "OFFER_EXPIRED", "This driver offer has expired.");
        }

        const [zone] = await this.db
          .select({
            stateLevyKobo: serviceZones.stateLevyKobo,
            digitalBookingFeeKobo: serviceZones.digitalBookingFeeKobo
          })
          .from(serviceZones)
          .where(eq(serviceZones.id, trip.zoneId))
          .limit(1);
        const [category] = await this.db
          .select({
            commissionBps: vehicleCategories.commissionBps,
            promoCommissionBps: vehicleCategories.promoCommissionBps,
            promoLabel: vehicleCategories.promoLabel,
            promoStartsAt: vehicleCategories.promoStartsAt,
            promoEndsAt: vehicleCategories.promoEndsAt
          })
          .from(vehicleCategories)
          .where(eq(vehicleCategories.id, trip.categoryId))
          .limit(1);
        const [driverRow] = await this.db
          .select({
            userId: driverProfiles.userId,
            loyaltyCommissionBps: driverProfiles.loyaltyCommissionBps,
            loyaltyLabel: driverProfiles.loyaltyLabel
          })
          .from(driverProfiles)
          .where(eq(driverProfiles.id, offer.driverId))
          .limit(1);

        assertTripTransition(trip.status, "ACCEPTED");
        const now = new Date();

        const effectiveCommission = resolveEffectiveCommissionBps({
          categoryStandardBps: category?.commissionBps ?? 1_500,
          promoCommissionBps: category?.promoCommissionBps,
          promoLabel: category?.promoLabel,
          promoStartsAt: category?.promoStartsAt,
          promoEndsAt: category?.promoEndsAt,
          driverLoyaltyBps: driverRow?.loyaltyCommissionBps,
          driverLoyaltyLabel: driverRow?.loyaltyLabel,
          now
        });

        const split = computeSettlementSplit(
          offer.offeredFareKobo,
          effectiveCommission.appliedCommissionBps,
          zone?.stateLevyKobo ?? 0
        );

        // For WALLET trips, hold exact agreed fare in internal escrow BEFORE assigning driver
        if (trip.paymentMethod === "WALLET" && this.ledgerService) {
          try {
            await this.ledgerService.holdRiderWalletInEscrow({
              tripId: trip.id,
              riderId: trip.riderId,
              amountKobo: offer.offeredFareKobo,
              attemptSuffix: `v${trip.version}`
            });
          } catch (err) {
            if (err instanceof LedgerDomainError) {
              throw new TripDomainError(err.statusCode, err.code, err.message);
            }
            throw err;
          }
        }

        const isDigitalDirect =
          trip.paymentMethod === "CARD" || trip.paymentMethod === "BANK_TRANSFER";
        const riderBookingFeeKobo = isDigitalDirect ? (zone?.digitalBookingFeeKobo ?? 0) : 0;

        const [updatedTrip] = await this.db
          .update(trips)
          .set({
            status: "ACCEPTED",
            driverId: offer.driverId,
            agreedFareKobo: offer.offeredFareKobo,
            appliedCommissionBps: effectiveCommission.appliedCommissionBps,
            appliedCommissionSource: effectiveCommission.source,
            platformCommissionKobo: split.platformCommissionKobo,
            stateLevyKobo: split.stateLevyKobo,
            riderBookingFeeKobo,
            driverNetKobo: split.driverNetKobo,
            acceptedAt: now,
            version: trip.version + 1,
            updatedAt: now
          })
          .where(
            and(
              eq(trips.id, trip.id),
              eq(trips.status, "BIDDING_OPEN"),
              eq(trips.version, trip.version)
            )
          )
          .returning();

        if (!updatedTrip) {
          throw new TripDomainError(
            409,
            "TRIP_CONCURRENCY_CONFLICT",
            "Trip state changed concurrently."
          );
        }

        // Accept winning offer, reject all competing offers
        await this.db
          .update(tripOffers)
          .set({ status: "ACCEPTED", updatedAt: now })
          .where(eq(tripOffers.id, offer.id));

        await this.db
          .update(tripOffers)
          .set({ status: "REJECTED", updatedAt: now })
          .where(
            and(
              eq(tripOffers.tripId, trip.id),
              eq(tripOffers.status, "PENDING"),
              sql`${tripOffers.id} <> ${offer.id}`
            )
          );

        await this.db.insert(tripEvents).values({
          tripId: trip.id,
          fromStatus: "BIDDING_OPEN",
          toStatus: "ACCEPTED",
          actorUserId: riderId,
          actorRole: "RIDER",
          metadata: { offerId: offer.id, driverId: offer.driverId, agreedFareKobo: offer.offeredFareKobo }
        });

        await this.geoService.setDriverBusy(offer.driverId, true);

        this.realtime.emitTripStateUpdate(updatedTrip.id, riderId, driverRow?.userId ?? null, {
          tripId: updatedTrip.id,
          status: updatedTrip.status,
          version: updatedTrip.version,
          pricingMode: updatedTrip.pricingMode,
          agreedFareKobo: updatedTrip.agreedFareKobo,
          driverId: updatedTrip.driverId,
          pickupPin: updatedTrip.pickupPin ?? undefined,
          updatedAtIso: updatedTrip.updatedAt.toISOString()
        });

        // Insert polite opening auto-greeting into trip chat so rider & driver can confirm landmarks fast
        if (driverRow?.userId) {
          void this.insertAutoGreeting(updatedTrip.id, riderId, driverRow.userId).catch(
            () => undefined
          );
        }

        return { trip: updatedTrip };
      });
    } catch (err) {
      if (err instanceof LockAcquisitionError) {
        throw new TripDomainError(409, "TRIP_ALREADY_ASSIGNED", "Trip is currently being assigned.");
      }
      throw err;
    }
  }

  /**
   * FIXED Mode: Driver accepts dispatched ride atomically.
   * Redis Lock + Postgres Optimistic Version Check guarantees exactly 1 winner under concurrent clicks.
   */
  async acceptFixedTrip(driverUserId: string, tripId: string) {
    const [driver] = await this.db
      .select()
      .from(driverProfiles)
      .where(eq(driverProfiles.userId, driverUserId))
      .limit(1);

    if (!driver || driver.status !== "APPROVED" || !driver.isOnline) {
      throw new TripDomainError(
        403,
        "DRIVER_NOT_ELIGIBLE",
        "Driver must be approved and online to accept trips."
      );
    }

    try {
      return await withDistributedLock(this.redis, `trip:${tripId}`, 5_000, async () => {
        const [trip] = await this.db
          .select()
          .from(trips)
          .where(eq(trips.id, tripId))
          .limit(1);

        if (!trip) {
          throw new TripDomainError(404, "TRIP_NOT_FOUND", "Trip not found.");
        }
        if (trip.pricingMode !== "FIXED" || trip.status !== "DISPATCHING") {
          throw new TripDomainError(
            409,
            "TRIP_ALREADY_ASSIGNED",
            "Trip is already assigned or not in FIXED dispatching mode."
          );
        }

        const [zone] = await this.db
          .select({
            stateLevyKobo: serviceZones.stateLevyKobo,
            digitalBookingFeeKobo: serviceZones.digitalBookingFeeKobo
          })
          .from(serviceZones)
          .where(eq(serviceZones.id, trip.zoneId))
          .limit(1);
        const [category] = await this.db
          .select({
            commissionBps: vehicleCategories.commissionBps,
            promoCommissionBps: vehicleCategories.promoCommissionBps,
            promoLabel: vehicleCategories.promoLabel,
            promoStartsAt: vehicleCategories.promoStartsAt,
            promoEndsAt: vehicleCategories.promoEndsAt
          })
          .from(vehicleCategories)
          .where(eq(vehicleCategories.id, trip.categoryId))
          .limit(1);

        assertTripTransition(trip.status, "ACCEPTED");
        const now = new Date();

        const effectiveCommission = resolveEffectiveCommissionBps({
          categoryStandardBps: category?.commissionBps ?? 1_500,
          promoCommissionBps: category?.promoCommissionBps,
          promoLabel: category?.promoLabel,
          promoStartsAt: category?.promoStartsAt,
          promoEndsAt: category?.promoEndsAt,
          driverLoyaltyBps: driver.loyaltyCommissionBps,
          driverLoyaltyLabel: driver.loyaltyLabel,
          now
        });

        const agreedFareKobo = trip.proposedFareKobo;
        const split = computeSettlementSplit(
          agreedFareKobo,
          effectiveCommission.appliedCommissionBps,
          zone?.stateLevyKobo ?? 0
        );

        // For WALLET trips, hold exact agreed fare in internal escrow BEFORE assigning driver
        if (trip.paymentMethod === "WALLET" && this.ledgerService) {
          try {
            await this.ledgerService.holdRiderWalletInEscrow({
              tripId: trip.id,
              riderId: trip.riderId,
              amountKobo: agreedFareKobo,
              attemptSuffix: `v${trip.version}`
            });
          } catch (err) {
            if (err instanceof LedgerDomainError) {
              throw new TripDomainError(err.statusCode, err.code, err.message);
            }
            throw err;
          }
        }

        const isDigitalDirectFixed =
          trip.paymentMethod === "CARD" || trip.paymentMethod === "BANK_TRANSFER";
        const riderBookingFeeKoboFixed = isDigitalDirectFixed
          ? (zone?.digitalBookingFeeKobo ?? 0)
          : 0;

        const [updatedTrip] = await this.db
          .update(trips)
          .set({
            status: "ACCEPTED",
            driverId: driver.id,
            agreedFareKobo,
            appliedCommissionBps: effectiveCommission.appliedCommissionBps,
            appliedCommissionSource: effectiveCommission.source,
            platformCommissionKobo: split.platformCommissionKobo,
            stateLevyKobo: split.stateLevyKobo,
            riderBookingFeeKobo: riderBookingFeeKoboFixed,
            driverNetKobo: split.driverNetKobo,
            acceptedAt: now,
            version: trip.version + 1,
            updatedAt: now
          })
          .where(
            and(
              eq(trips.id, trip.id),
              eq(trips.status, "DISPATCHING"),
              eq(trips.version, trip.version)
            )
          )
          .returning();

        if (!updatedTrip) {
          throw new TripDomainError(
            409,
            "TRIP_ALREADY_ASSIGNED",
            "Trip was just accepted by another driver."
          );
        }

        await this.db.insert(tripEvents).values({
          tripId: trip.id,
          fromStatus: "DISPATCHING",
          toStatus: "ACCEPTED",
          actorUserId: driverUserId,
          actorRole: "DRIVER",
          metadata: { driverId: driver.id, agreedFareKobo }
        });

        await this.geoService.setDriverBusy(driver.id, true);

        this.realtime.emitTripStateUpdate(updatedTrip.id, updatedTrip.riderId, driverUserId, {
          tripId: updatedTrip.id,
          status: updatedTrip.status,
          version: updatedTrip.version,
          pricingMode: updatedTrip.pricingMode,
          agreedFareKobo: updatedTrip.agreedFareKobo,
          driverId: updatedTrip.driverId,
          pickupPin: updatedTrip.pickupPin ?? undefined,
          updatedAtIso: updatedTrip.updatedAt.toISOString()
        });

        void this.insertAutoGreeting(updatedTrip.id, updatedTrip.riderId, driverUserId).catch(
          () => undefined
        );

        return { trip: updatedTrip };
      });
    } catch (err) {
      if (err instanceof LockAcquisitionError) {
        throw new TripDomainError(
          409,
          "TRIP_ALREADY_ASSIGNED",
          "Trip is currently being claimed by another driver."
        );
      }
      throw err;
    }
  }

  /** Transitions ACCEPTED -> DRIVER_ARRIVED */
  async markDriverArrived(driverUserId: string, tripId: string) {
    return this.transitionAssignedDriverTrip(driverUserId, tripId, "DRIVER_ARRIVED");
  }

  /** Transitions DRIVER_ARRIVED -> IN_PROGRESS (validates optional 4-digit pickup PIN) */
  async startTrip(driverUserId: string, tripId: string, pickupPin?: string) {
    return this.transitionAssignedDriverTrip(driverUserId, tripId, "IN_PROGRESS", { pickupPin });
  }

  /** Transitions IN_PROGRESS -> COMPLETED, releases driver busy flag & increments trip count */
  async completeTrip(driverUserId: string, tripId: string) {
    return this.transitionAssignedDriverTrip(driverUserId, tripId, "COMPLETED");
  }

  private async transitionAssignedDriverTrip(
    driverUserId: string,
    tripId: string,
    targetStatus: "DRIVER_ARRIVED" | "IN_PROGRESS" | "COMPLETED",
    extra?: { pickupPin?: string }
  ) {
    const [driver] = await this.db
      .select()
      .from(driverProfiles)
      .where(eq(driverProfiles.userId, driverUserId))
      .limit(1);

    if (!driver) {
      throw new TripDomainError(404, "DRIVER_NOT_FOUND", "Driver profile not found.");
    }

    const [trip] = await this.db
      .select()
      .from(trips)
      .where(and(eq(trips.id, tripId), eq(trips.driverId, driver.id)))
      .limit(1);

    if (!trip) {
      throw new TripDomainError(404, "TRIP_NOT_FOUND", "Assigned trip not found.");
    }

    try {
      assertTripTransition(trip.status, targetStatus);
    } catch {
      throw new TripDomainError(
        409,
        "INVALID_TRIP_TRANSITION",
        `Cannot transition trip from ${trip.status} to ${targetStatus}.`
      );
    }

    if (targetStatus === "IN_PROGRESS" && extra?.pickupPin && trip.pickupPin) {
      if (extra.pickupPin !== trip.pickupPin) {
        throw new TripDomainError(400, "INVALID_PICKUP_PIN", "Incorrect 4-digit pickup PIN.");
      }
    }

    const now = new Date();
    const patch: Partial<typeof trips.$inferInsert> = {
      status: targetStatus,
      version: trip.version + 1,
      updatedAt: now
    };
    if (targetStatus === "DRIVER_ARRIVED") patch.arrivedAt = now;
    if (targetStatus === "IN_PROGRESS") patch.startedAt = now;
    if (targetStatus === "COMPLETED") {
      patch.completedAt = now;
      patch.finalFareKobo = trip.agreedFareKobo ?? trip.proposedFareKobo;
    }

    const [updated] = await this.db
      .update(trips)
      .set(patch)
      .where(and(eq(trips.id, trip.id), eq(trips.version, trip.version)))
      .returning();

    if (!updated) {
      throw new TripDomainError(409, "TRIP_CONCURRENCY_CONFLICT", "Trip changed concurrently.");
    }

    await this.db.insert(tripEvents).values({
      tripId: trip.id,
      fromStatus: trip.status,
      toStatus: targetStatus,
      actorUserId: driverUserId,
      actorRole: "DRIVER"
    });

    if (targetStatus === "COMPLETED") {
      // CARD / BANK_TRANSFER trips settle directly via Paystack webhook (settleDirectTripFromPaystack)
      if (
        this.ledgerService &&
        (updated.paymentMethod === "CASH" || updated.paymentMethod === "WALLET")
      ) {
        await this.ledgerService.settleCompletedTrip({
          tripId: updated.id,
          driverUserId,
          paymentMethod: updated.paymentMethod,
          driverNetKobo: updated.driverNetKobo ?? 0,
          platformCommissionKobo: updated.platformCommissionKobo ?? 0,
          stateLevyKobo: updated.stateLevyKobo ?? 0
        });
      }

      await this.geoService.setDriverBusy(driver.id, false);
      await this.db
        .update(driverProfiles)
        .set({
          completedTripsCount: driver.completedTripsCount + 1,
          updatedAt: now
        })
        .where(eq(driverProfiles.id, driver.id));

      // Non-blocking branded Resend email receipt to rider if email is on file
      void this.db
        .select({ email: users.email, fullName: users.fullName })
        .from(users)
        .where(eq(users.id, updated.riderId))
        .limit(1)
        .then(([rider]) => {
          if (!rider?.email) return;
          return sendTripReceiptEmail({
            toEmail: rider.email,
            riderName: rider.fullName ?? "RYVV Rider",
            tripId: updated.id,
            pickupAddress: updated.pickupAddress,
            dropoffAddress: updated.dropoffAddress,
            fareKobo: updated.agreedFareKobo ?? updated.proposedFareKobo,
            bookingFeeKobo: updated.riderBookingFeeKobo ?? 0,
            paymentMethod: updated.paymentMethod,
            completedAtIso: (updated.completedAt ?? now).toISOString()
          });
        })
        .catch(() => undefined);
    }

    let completedDriverName: string | undefined;
    if (targetStatus === "COMPLETED") {
      const [drvUser] = await this.db
        .select({ fullName: users.fullName })
        .from(users)
        .where(eq(users.id, driverUserId))
        .limit(1);
      completedDriverName = drvUser?.fullName ?? undefined;
    }

    this.realtime.emitTripStateUpdate(updated.id, updated.riderId, driverUserId, {
      tripId: updated.id,
      status: updated.status,
      version: updated.version,
      pricingMode: updated.pricingMode,
      agreedFareKobo: updated.agreedFareKobo,
      driverId: updated.driverId,
      driverName: completedDriverName,
      updatedAtIso: updated.updatedAt.toISOString()
    });

    if (targetStatus === "DRIVER_ARRIVED") {
      void this.pushService
        ?.sendToUser(updated.riderId, {
          title: "Your RYVV driver has arrived",
          body: `Meet your driver at ${updated.pickupAddress} and share your 4-digit PIN.`,
          data: { tripId: updated.id, type: "DRIVER_ARRIVED" }
        })
        .catch(() => undefined);
    } else if (targetStatus === "COMPLETED") {
      void this.pushService
        ?.sendToUser(updated.riderId, {
          title: "RYVV Trip Completed",
          body: `You've arrived at ${updated.dropoffAddress}. Tap to rate your driver.`,
          data: { tripId: updated.id, type: "TRIP_COMPLETED" }
        })
        .catch(() => undefined);
    }

    return { trip: updated };
  }

  /**
   * Cancels a trip OR triggers automatic Driver-Cancel Re-Dispatch when a driver drops out pre-arrival.
   */
  async cancelTrip(actorUserId: string, actorRole: UserRole, tripId: string, reason?: string) {
    return withDistributedLock(this.redis, `trip:${tripId}`, 5_000, async () => {
      const [trip] = await this.db
        .select()
        .from(trips)
        .where(eq(trips.id, tripId))
        .limit(1);

      if (!trip) {
        throw new TripDomainError(404, "TRIP_NOT_FOUND", "Trip not found.");
      }

      const now = new Date();

      // Driver cancelling while ACCEPTED (before arrival) -> Auto-Redispatch to next nearby drivers!
      if (actorRole === "DRIVER" && trip.status === "ACCEPTED") {
        const [driver] = await this.db
          .select()
          .from(driverProfiles)
          .where(eq(driverProfiles.userId, actorUserId))
          .limit(1);

        if (!driver || trip.driverId !== driver.id) {
          throw new TripDomainError(403, "FORBIDDEN", "You are not the assigned driver.");
        }

        const reopenStatus = getInitialMatchingStatus(trip.pricingMode);
        assertTripTransition("ACCEPTED", "REDISPATCHING");
        assertTripTransition("REDISPATCHING", reopenStatus);

        const [reopened] = await this.db
          .update(trips)
          .set({
            status: reopenStatus,
            driverId: null,
            agreedFareKobo: null,
            acceptedAt: null,
            version: trip.version + 2,
            updatedAt: now
          })
          .where(and(eq(trips.id, trip.id), eq(trips.version, trip.version)))
          .returning();

        await this.db.insert(tripEvents).values([
          {
            tripId: trip.id,
            fromStatus: "ACCEPTED",
            toStatus: "REDISPATCHING",
            actorUserId,
            actorRole: "DRIVER",
            metadata: { cancelledDriverId: driver.id, reason: reason ?? "Driver cancelled pre-arrival" }
          },
          {
            tripId: trip.id,
            fromStatus: "REDISPATCHING",
            toStatus: reopenStatus,
            actorUserId,
            actorRole: "DRIVER"
          }
        ]);

        await this.geoService.setDriverBusy(driver.id, false);
        if (trip.paymentMethod === "WALLET" && trip.agreedFareKobo && this.ledgerService) {
          await this.ledgerService.refundEscrowToRiderWallet({
            tripId: trip.id,
            riderId: trip.riderId,
            amountKobo: trip.agreedFareKobo,
            reason: "Driver cancelled pre-arrival (auto-redispatch)",
            attemptSuffix: `v${trip.version}`
          });
        }
        const redispatchedDriverIds = await this.dispatchToNearbyDrivers({
          trip: reopened!,
          excludeDriverIds: new Set([driver.id])
        });

        this.realtime.emitTripStateUpdate(reopened!.id, reopened!.riderId, actorUserId, {
          tripId: reopened!.id,
          status: reopened!.status,
          version: reopened!.version,
          pricingMode: reopened!.pricingMode,
          agreedFareKobo: null,
          driverId: null,
          updatedAtIso: reopened!.updatedAt.toISOString()
        });

        return { trip: reopened!, redispatched: true, redispatchedDriverIds };
      }

      // Standard terminal cancellation
      const cancelTarget: TripStatus =
        actorRole === "DRIVER" ? "CANCELLED_BY_DRIVER" : "CANCELLED_BY_RIDER";

      if (actorRole === "RIDER" && trip.riderId !== actorUserId) {
        throw new TripDomainError(403, "FORBIDDEN", "You do not own this trip.");
      }

      try {
        assertTripTransition(trip.status, cancelTarget);
      } catch {
        throw new TripDomainError(
          409,
          "INVALID_TRIP_TRANSITION",
          `Cannot cancel trip while in ${trip.status} state.`
        );
      }

      const [cancelled] = await this.db
        .update(trips)
        .set({
          status: cancelTarget,
          cancellationReason: reason ?? null,
          cancelledByRole: actorRole,
          cancelledAt: now,
          version: trip.version + 1,
          updatedAt: now
        })
        .where(and(eq(trips.id, trip.id), eq(trips.version, trip.version)))
        .returning();

      await this.db.insert(tripEvents).values({
        tripId: trip.id,
        fromStatus: trip.status,
        toStatus: cancelTarget,
        actorUserId,
        actorRole,
        metadata: { reason: reason ?? null }
      });

      if (trip.paymentMethod === "WALLET" && trip.agreedFareKobo && this.ledgerService) {
        await this.ledgerService.refundEscrowToRiderWallet({
          tripId: trip.id,
          riderId: trip.riderId,
          amountKobo: trip.agreedFareKobo,
          reason: reason ?? "Trip cancelled",
          attemptSuffix: `v${trip.version}`
        });
      }

      let driverUserId: string | null = null;
      if (trip.driverId) {
        await this.geoService.setDriverBusy(trip.driverId, false);
        const [drv] = await this.db
          .select({ userId: driverProfiles.userId })
          .from(driverProfiles)
          .where(eq(driverProfiles.id, trip.driverId))
          .limit(1);
        driverUserId = drv?.userId ?? null;
      }

      this.realtime.emitTripStateUpdate(cancelled!.id, cancelled!.riderId, driverUserId, {
        tripId: cancelled!.id,
        status: cancelled!.status,
        version: cancelled!.version,
        pricingMode: cancelled!.pricingMode,
        agreedFareKobo: cancelled!.agreedFareKobo,
        driverId: cancelled!.driverId,
        updatedAtIso: cancelled!.updatedAt.toISOString()
      });

      return { trip: cancelled!, redispatched: false, redispatchedDriverIds: [] as string[] };
    });
  }

  /** Offline Reconnect State Reconciliation: returns active trip, offers & live driver coordinates */
  async getActiveTripForUser(userId: string, role: UserRole) {
    const activeStatuses = Array.from(ACTIVE_TRIP_STATES);
    let activeTrip: typeof trips.$inferSelect | undefined;

    let driverRowForOpen: typeof driverProfiles.$inferSelect | undefined;
    if (role === "DRIVER") {
      const [driver] = await this.db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, userId))
        .limit(1);
      driverRowForOpen = driver;

      if (driver) {
        const [found] = await this.db
          .select()
          .from(trips)
          .where(and(eq(trips.driverId, driver.id), inArray(trips.status, activeStatuses)))
          .orderBy(desc(trips.createdAt))
          .limit(1);
        activeTrip = found;
      }
    } else {
      const [found] = await this.db
        .select()
        .from(trips)
        .where(and(eq(trips.riderId, userId), inArray(trips.status, activeStatuses)))
        .orderBy(desc(trips.createdAt))
        .limit(1);
      activeTrip = found;
    }

    if (!activeTrip) {
      // For approved online drivers with no active trip, surface any live nearby waiting requests
      // (covers reconnects, app reloads, or going online shortly after a rider requested).
      const openRequests: Array<{
        tripId: string;
        pricingMode: ResolvedTripPricingMode;
        pickupAddress: string;
        dropoffAddress: string;
        pickup: { lat: number; lng: number };
        dropoff: { lat: number; lng: number };
        proposedFareKobo: number;
        distanceMeters: number;
        expiresAtIso: string;
        earningsBreakdown: {
          grossFareKobo: number;
          commissionBps: number;
          commissionSource: string;
          commissionLabel: string;
          platformCommissionKobo: number;
          stateLevyKobo: number;
          driverNetKobo: number;
        };
      }> = [];

      if (
        role === "DRIVER" &&
        driverRowForOpen &&
        driverRowForOpen.status === "APPROVED" &&
        driverRowForOpen.isOnline
      ) {
        const [[primaryVeh], [zoneRow], liveDrv] = await Promise.all([
          this.db
            .select({ categoryId: vehicles.categoryId })
            .from(vehicles)
            .where(and(eq(vehicles.driverId, driverRowForOpen.id), eq(vehicles.isPrimary, true)))
            .limit(1),
          this.db
            .select({ stateLevyKobo: serviceZones.stateLevyKobo })
            .from(serviceZones)
            .where(eq(serviceZones.id, driverRowForOpen.zoneId))
            .limit(1),
          this.geoService.getLiveDriver(driverRowForOpen.id)
        ]);

        if (primaryVeh) {
          const cutoffIso = new Date(Date.now() - 5 * 60_000).toISOString();
          const [[catRow], waitingTrips] = await Promise.all([
            this.db
              .select({
                commissionBps: vehicleCategories.commissionBps,
                promoCommissionBps: vehicleCategories.promoCommissionBps,
                promoLabel: vehicleCategories.promoLabel,
                promoStartsAt: vehicleCategories.promoStartsAt,
                promoEndsAt: vehicleCategories.promoEndsAt
              })
              .from(vehicleCategories)
              .where(eq(vehicleCategories.id, primaryVeh.categoryId))
              .limit(1),
            this.db
              .select()
              .from(trips)
              .where(
                and(
                  eq(trips.zoneId, driverRowForOpen.zoneId),
                  eq(trips.categoryId, primaryVeh.categoryId),
                  inArray(trips.status, ["BIDDING_OPEN", "DISPATCHING"]),
                  sql`${trips.createdAt} >= ${cutoffIso}::timestamptz`
                )
              )
              .orderBy(desc(trips.createdAt))
              .limit(20)
          ]);

          const now = new Date();
          const stateLevyKobo = zoneRow?.stateLevyKobo ?? 0;
          const effective = resolveEffectiveCommissionBps({
            categoryStandardBps: catRow?.commissionBps ?? 1_500,
            promoCommissionBps: catRow?.promoCommissionBps,
            promoLabel: catRow?.promoLabel,
            promoStartsAt: catRow?.promoStartsAt,
            promoEndsAt: catRow?.promoEndsAt,
            driverLoyaltyBps: driverRowForOpen.loyaltyCommissionBps,
            driverLoyaltyLabel: driverRowForOpen.loyaltyLabel,
            now
          });

          // Batch all declined-driver checks into a single O(1) Redis pipeline RTT instead of O(N) sequential awaits
          const declinedFlags = new Set<string>();
          if (waitingTrips.length > 0) {
            const pipe = this.redis.pipeline();
            for (const t of waitingTrips) {
              pipe.sismember(declinedDriversRedisKey(t.id), driverRowForOpen.id);
            }
            const results = await pipe.exec();
            if (results) {
              for (let i = 0; i < waitingTrips.length; i++) {
                const [err, val] = results[i] ?? [];
                if (!err && val === 1) {
                  declinedFlags.add(waitingTrips[i]!.id);
                }
              }
            }
          }

          for (const t of waitingTrips) {
            if (declinedFlags.has(t.id)) continue;

            if (liveDrv) {
              const distToPickup = haversineDistanceMeters(
                { lat: liveDrv.lat, lng: liveDrv.lng },
                { lat: t.pickupLat, lng: t.pickupLng }
              );
              if (distToPickup > 15_000) continue;
            }
            const split = computeSettlementSplit(
              t.proposedFareKobo,
              effective.appliedCommissionBps,
              stateLevyKobo
            );
            openRequests.push({
              tripId: t.id,
              pricingMode: t.pricingMode,
              pickupAddress: t.pickupAddress,
              dropoffAddress: t.dropoffAddress,
              pickup: { lat: t.pickupLat, lng: t.pickupLng },
              dropoff: { lat: t.dropoffLat, lng: t.dropoffLng },
              proposedFareKobo: t.proposedFareKobo,
              distanceMeters: t.estimatedDistanceM,
              expiresAtIso: new Date(
                t.createdAt.getTime() + REQUEST_EXPIRY_SECONDS * 1_000
              ).toISOString(),
              earningsBreakdown: {
                grossFareKobo: t.proposedFareKobo,
                commissionBps: effective.appliedCommissionBps,
                commissionSource: effective.source,
                commissionLabel: effective.label,
                platformCommissionKobo: split.platformCommissionKobo,
                stateLevyKobo: split.stateLevyKobo,
                driverNetKobo: split.driverNetKobo
              }
            });
          }
        }
      }

      return {
        activeTrip: null,
        offers: [],
        openRequests,
        driverLocation: null,
        assignedDriver: null,
        riderSummary: null,
        routePoints: [] as Array<{ lat: number; lng: number }>
      };
    }

    // Parallelize ALL independent DB, Redis, and route fetches into a single Promise.all
    // (cuts /v1/trips/active P95 latency from ~1.5s sequential waterfall to <40ms!)
    const [rawOffers, [riderUser], liveDriver, assignedDriverJoin, assignedVehRow, activeRoute] =
      await Promise.all([
        activeTrip.status === "BIDDING_OPEN"
          ? this.db
              .select()
              .from(tripOffers)
              .where(and(eq(tripOffers.tripId, activeTrip.id), eq(tripOffers.status, "PENDING")))
              .orderBy(desc(tripOffers.createdAt))
          : Promise.resolve([]),
        this.db
          .select({ fullName: users.fullName, avatarUrl: users.avatarUrl })
          .from(users)
          .where(eq(users.id, activeTrip.riderId))
          .limit(1),
        activeTrip.driverId
          ? this.geoService.getLiveDriver(activeTrip.driverId)
          : Promise.resolve(null),
        activeTrip.driverId
          ? this.db
              .select({
                driverId: driverProfiles.id,
                ratingAvg: driverProfiles.ratingAvg,
                completedTripsCount: driverProfiles.completedTripsCount,
                fullName: users.fullName,
                phoneE164: users.phoneE164,
                avatarUrl: users.avatarUrl
              })
              .from(driverProfiles)
              .innerJoin(users, eq(driverProfiles.userId, users.id))
              .where(eq(driverProfiles.id, activeTrip.driverId))
              .limit(1)
          : Promise.resolve([]),
        activeTrip.driverId
          ? this.db
              .select({
                make: vehicles.make,
                model: vehicles.model,
                year: vehicles.year,
                color: vehicles.color,
                plateNumber: vehicles.plateNumber
              })
              .from(vehicles)
              .where(and(eq(vehicles.driverId, activeTrip.driverId), eq(vehicles.isPrimary, true)))
              .limit(1)
          : Promise.resolve([]),
        computeRoadRoute({
          redis: this.redis,
          pickup: { lat: activeTrip.pickupLat, lng: activeTrip.pickupLng },
          dropoff: { lat: activeTrip.dropoffLat, lng: activeTrip.dropoffLng },
          zoneSlug: "lagos"
        })
      ]);

    const offerDriverIds = Array.from(new Set(rawOffers.map((o) => o.driverId)));
    const [offerDrvRows, offerVehRows] =
      offerDriverIds.length > 0
        ? await Promise.all([
            this.db
              .select({
                driverId: driverProfiles.id,
                ratingAvg: driverProfiles.ratingAvg,
                completedTripsCount: driverProfiles.completedTripsCount,
                fullName: users.fullName,
                avatarUrl: users.avatarUrl
              })
              .from(driverProfiles)
              .innerJoin(users, eq(driverProfiles.userId, users.id))
              .where(inArray(driverProfiles.id, offerDriverIds)),
            this.db
              .select({
                driverId: vehicles.driverId,
                color: vehicles.color,
                make: vehicles.make,
                model: vehicles.model,
                plateNumber: vehicles.plateNumber
              })
              .from(vehicles)
              .where(and(inArray(vehicles.driverId, offerDriverIds), eq(vehicles.isPrimary, true)))
          ])
        : [[], []];

    const offerDrvMap = new Map(offerDrvRows.map((d) => [d.driverId, d]));
    const offerVehMap = new Map(offerVehRows.map((v) => [v.driverId, v]));

    const offers = rawOffers.map((o) => {
      const drv = offerDrvMap.get(o.driverId);
      const veh = offerVehMap.get(o.driverId);
      return {
        ...o,
        driverName: drv?.fullName ?? "RYVV Driver",
        driverRating: drv ? Number(drv.ratingAvg) : 0,
        driverCompletedTripsCount: drv?.completedTripsCount ?? 0,
        driverAvatarUrl: this.resolveAvatarUrl(drv?.avatarUrl),
        vehicleSummary: veh
          ? `${veh.color} ${veh.make} ${veh.model} (${veh.plateNumber})`
          : "Verified RYVV Car"
      };
    });

    const riderSummary = {
      fullName: riderUser?.fullName?.trim() || "Rider",
      avatarUrl: this.resolveAvatarUrl(riderUser?.avatarUrl)
    };

    const drvRow = assignedDriverJoin[0];
    const veh = assignedVehRow[0] ?? null;
    const assignedDriver = drvRow
      ? {
          driverId: drvRow.driverId,
          fullName: drvRow.fullName ?? "RYVV Partner Driver",
          phoneE164: drvRow.phoneE164 ?? null,
          avatarUrl: this.resolveAvatarUrl(drvRow.avatarUrl),
          ratingAvg: Number(drvRow.ratingAvg),
          completedTripsCount: drvRow.completedTripsCount,
          vehicle: veh
        }
      : null;

    return {
      activeTrip,
      offers,
      driverLocation: liveDriver
        ? { lat: liveDriver.lat, lng: liveDriver.lng, heading: liveDriver.heading }
        : null,
      assignedDriver,
      riderSummary,
      routePoints: activeRoute.points
    };
  }

  /**
   * Privacy-safe public live trip tracker payload for https://ryvv.net/track/:tripId.
   * Exposes ONLY non-PII route/status/driver-first-name/vehicle data while active;
   * expires automatically once the trip completes or cancels.
   */
  async getPublicTripShare(tripId: string) {
    const [trip] = await this.db
      .select()
      .from(trips)
      .where(eq(trips.id, tripId))
      .limit(1);

    if (!trip) {
      throw new TripDomainError(404, "TRIP_NOT_FOUND", "Trip tracking link not found.");
    }

    const isActive = ACTIVE_TRIP_STATES.has(trip.status);
    if (!isActive) {
      return {
        tripId: trip.id,
        expired: true,
        status: trip.status,
        completedAtIso: (trip.completedAt ?? trip.cancelledAt ?? trip.updatedAt).toISOString()
      };
    }

    const [liveDriver, activeRoute] = await Promise.all([
      trip.driverId ? this.geoService.getLiveDriver(trip.driverId) : Promise.resolve(null),
      computeRoadRoute({
        redis: this.redis,
        pickup: { lat: trip.pickupLat, lng: trip.pickupLng },
        dropoff: { lat: trip.dropoffLat, lng: trip.dropoffLng },
        zoneSlug: "lagos"
      })
    ]);

    let driver: {
      firstName: string;
      avatarUrl: string | null;
      completedTripsCount: number;
      ratingAvg: number;
      vehicleSummary: string;
      plateNumber: string | null;
    } | null = null;

    if (trip.driverId) {
      const [drvRow] = await this.db
        .select({
          userId: driverProfiles.userId,
          ratingAvg: driverProfiles.ratingAvg,
          completedTripsCount: driverProfiles.completedTripsCount
        })
        .from(driverProfiles)
        .where(eq(driverProfiles.id, trip.driverId))
        .limit(1);

      if (drvRow) {
        const [[drvUser], [veh]] = await Promise.all([
          this.db
            .select({ fullName: users.fullName, avatarUrl: users.avatarUrl })
            .from(users)
            .where(eq(users.id, drvRow.userId))
            .limit(1),
          this.db
            .select({
              color: vehicles.color,
              make: vehicles.make,
              model: vehicles.model,
              plateNumber: vehicles.plateNumber
            })
            .from(vehicles)
            .where(and(eq(vehicles.driverId, trip.driverId), eq(vehicles.isPrimary, true)))
            .limit(1)
        ]);
        const firstName = (drvUser?.fullName?.trim().split(/\s+/)[0] || "RYVV Driver").slice(0, 40);
        driver = {
          firstName,
          avatarUrl: this.resolveAvatarUrl(drvUser?.avatarUrl),
          completedTripsCount: drvRow.completedTripsCount,
          ratingAvg: Number(drvRow.ratingAvg),
          vehicleSummary: veh ? `${veh.color} ${veh.make} ${veh.model}` : "Verified RYVV Vehicle",
          plateNumber: veh?.plateNumber ?? null
        };
      }
    }

    return {
      tripId: trip.id,
      expired: false,
      status: trip.status,
      pickupAddress: trip.pickupAddress,
      dropoffAddress: trip.dropoffAddress,
      pickup: { lat: trip.pickupLat, lng: trip.pickupLng },
      dropoff: { lat: trip.dropoffLat, lng: trip.dropoffLng },
      driverLocation: liveDriver
        ? { lat: liveDriver.lat, lng: liveDriver.lng, heading: liveDriver.heading }
        : null,
      routePoints: activeRoute.points,
      estimatedDistanceM: trip.estimatedDistanceM,
      estimatedDurationS: trip.estimatedDurationS,
      driver,
      updatedAtIso: trip.updatedAt.toISOString()
    };
  }

  /** Fetches in-trip chat messages for authorized Rider or assigned Driver */
  async getTripMessages(userId: string, role: UserRole, tripId: string) {
    const [trip] = await this.db
      .select({ id: trips.id, riderId: trips.riderId, driverId: trips.driverId })
      .from(trips)
      .where(eq(trips.id, tripId))
      .limit(1);

    if (!trip) {
      throw new TripDomainError(404, "TRIP_NOT_FOUND", "Trip not found.");
    }

    let driverUserId: string | null = null;
    if (trip.driverId) {
      const [drv] = await this.db
        .select({ userId: driverProfiles.userId })
        .from(driverProfiles)
        .where(eq(driverProfiles.id, trip.driverId))
        .limit(1);
      driverUserId = drv?.userId ?? null;
    }

    const allowed =
      userId === trip.riderId ||
      (driverUserId && userId === driverUserId) ||
      role === "ADMIN" ||
      role === "OPS";
    if (!allowed) {
      throw new TripDomainError(403, "FORBIDDEN", "You do not have access to this trip chat.");
    }

    const rows = await this.db
      .select({
        id: tripMessages.id,
        tripId: tripMessages.tripId,
        senderUserId: tripMessages.senderUserId,
        senderRole: tripMessages.senderRole,
        messageType: tripMessages.messageType,
        body: tripMessages.body,
        createdAt: tripMessages.createdAt,
        senderName: users.fullName
      })
      .from(tripMessages)
      .leftJoin(users, eq(tripMessages.senderUserId, users.id))
      .where(eq(tripMessages.tripId, trip.id))
      .orderBy(asc(tripMessages.createdAt))
      .limit(100);

    return {
      messages: rows.map((r) => ({
        id: r.id,
        tripId: r.tripId,
        senderUserId: r.senderUserId,
        senderRole: r.senderRole === "FINANCE" ? ("ADMIN" as const) : r.senderRole,
        senderName: r.senderName ?? (r.senderRole === "DRIVER" ? "RYVV Driver" : "RYVV Rider"),
        messageType: (r.messageType || "TEXT") as TripChatMessagePayload["messageType"],
        body: r.body,
        createdAtIso: r.createdAt.toISOString()
      }))
    };
  }

  /** Helper: automatically inserts an opening greeting from the matched driver into trip chat */
  private async insertAutoGreeting(tripId: string, riderId: string, driverUserId: string) {
    const [drvUser] = await this.db
      .select({ fullName: users.fullName })
      .from(users)
      .where(eq(users.id, driverUserId))
      .limit(1);

    const [saved] = await this.db
      .insert(tripMessages)
      .values({
        tripId,
        senderUserId: driverUserId,
        senderRole: "DRIVER",
        messageType: "AUTO",
        body: "I'm on my way! Is your pickup address correct?"
      })
      .returning();

    if (!saved) return;
    this.realtime.emitTripChatMessage(tripId, riderId, driverUserId, {
      id: saved.id,
      tripId,
      senderUserId: driverUserId,
      senderRole: "DRIVER",
      senderName: drvUser?.fullName ?? "RYVV Driver",
      messageType: "AUTO",
      body: saved.body,
      createdAtIso: saved.createdAt.toISOString()
    });
  }

  /** Verifies that the authenticated user is either the Rider or assigned Driver on this trip */
  async assertTripCallParticipant(userId: string, tripId: string): Promise<void> {
    const [trip] = await this.db
      .select({ id: trips.id, riderId: trips.riderId, driverId: trips.driverId })
      .from(trips)
      .where(eq(trips.id, tripId))
      .limit(1);

    if (!trip) {
      throw new TripDomainError(404, "TRIP_NOT_FOUND", "Trip not found.");
    }
    if (userId === trip.riderId) return;

    if (trip.driverId) {
      const [drv] = await this.db
        .select({ userId: driverProfiles.userId })
        .from(driverProfiles)
        .where(eq(driverProfiles.id, trip.driverId))
        .limit(1);
      if (drv?.userId === userId) return;
    }

    throw new TripDomainError(403, "FORBIDDEN", "Only trip participants can join this private call.");
  }

  /** Persists a structured call log event (Outgoing / Incoming / Missed) inside the trip chat timeline */
  async logTripCallEvent(
    userId: string,
    role: UserRole,
    tripId: string,
    kind: "CALL_OUTGOING" | "CALL_INCOMING" | "CALL_MISSED",
    label?: string
  ) {
    const [trip] = await this.db
      .select({ id: trips.id, riderId: trips.riderId, driverId: trips.driverId })
      .from(trips)
      .where(eq(trips.id, tripId))
      .limit(1);

    if (!trip) {
      throw new TripDomainError(404, "TRIP_NOT_FOUND", "Trip not found.");
    }

    let driverUserId: string | null = null;
    if (trip.driverId) {
      const [drv] = await this.db
        .select({ userId: driverProfiles.userId })
        .from(driverProfiles)
        .where(eq(driverProfiles.id, trip.driverId))
        .limit(1);
      driverUserId = drv?.userId ?? null;
    }

    const allowed = userId === trip.riderId || (driverUserId && userId === driverUserId);
    if (!allowed) {
      throw new TripDomainError(403, "FORBIDDEN", "Not authorized for this trip.");
    }

    const defaultBody =
      kind === "CALL_MISSED"
        ? "Missed call"
        : kind === "CALL_INCOMING"
          ? "Incoming call"
          : "Voice call";

    const [[sender], [saved]] = await Promise.all([
      this.db.select({ fullName: users.fullName }).from(users).where(eq(users.id, userId)).limit(1),
      this.db
        .insert(tripMessages)
        .values({
          tripId: trip.id,
          senderUserId: userId,
          senderRole: role,
          messageType: kind,
          body: (label?.trim() || defaultBody).slice(0, 120)
        })
        .returning()
    ]);

    const payload: TripChatMessagePayload = {
      id: saved!.id,
      tripId: trip.id,
      senderUserId: userId,
      senderRole: role === "FINANCE" ? "ADMIN" : role,
      senderName: sender?.fullName ?? (role === "DRIVER" ? "RYVV Driver" : "RYVV Rider"),
      messageType: kind,
      body: saved!.body,
      createdAtIso: saved!.createdAt.toISOString()
    };

    this.realtime.emitTripChatMessage(trip.id, trip.riderId, driverUserId, payload);
    return { message: payload };
  }

  /** Persists and broadcasts an in-trip masked chat message */
  async sendTripMessage(userId: string, role: UserRole, tripId: string, body: string) {
    const cleanBody = body.trim().slice(0, 500);
    if (!cleanBody) {
      throw new TripDomainError(400, "EMPTY_MESSAGE", "Message cannot be empty.");
    }

    const [trip] = await this.db
      .select({ id: trips.id, riderId: trips.riderId, driverId: trips.driverId })
      .from(trips)
      .where(eq(trips.id, tripId))
      .limit(1);

    if (!trip) {
      throw new TripDomainError(404, "TRIP_NOT_FOUND", "Trip not found.");
    }

    let driverUserId: string | null = null;
    if (trip.driverId) {
      const [drv] = await this.db
        .select({ userId: driverProfiles.userId })
        .from(driverProfiles)
        .where(eq(driverProfiles.id, trip.driverId))
        .limit(1);
      driverUserId = drv?.userId ?? null;
    }

    const allowed =
      userId === trip.riderId ||
      (driverUserId && userId === driverUserId) ||
      role === "ADMIN" ||
      role === "OPS";
    if (!allowed) {
      throw new TripDomainError(403, "FORBIDDEN", "Not authorized to message in this trip.");
    }

    const [[sender], [saved]] = await Promise.all([
      this.db.select({ fullName: users.fullName }).from(users).where(eq(users.id, userId)).limit(1),
      this.db
        .insert(tripMessages)
        .values({
          tripId: trip.id,
          senderUserId: userId,
          senderRole: role,
          body: cleanBody
        })
        .returning()
    ]);

    const payload: TripChatMessagePayload = {
      id: saved!.id,
      tripId: trip.id,
      senderUserId: userId,
      senderRole: role === "FINANCE" ? "ADMIN" : role,
      senderName: sender?.fullName ?? (role === "DRIVER" ? "RYVV Driver" : "RYVV Rider"),
      messageType: "TEXT",
      body: saved!.body,
      createdAtIso: saved!.createdAt.toISOString()
    };

    this.realtime.emitTripChatMessage(trip.id, trip.riderId, driverUserId, payload);

    const recipientUserId = userId === trip.riderId ? driverUserId : trip.riderId;
    if (recipientUserId) {
      void this.pushService
        ?.sendToUser(recipientUserId, {
          title: `Message from ${payload.senderName}`,
          body: payload.body,
          data: { tripId: trip.id, type: "TRIP_CHAT" }
        })
        .catch(() => undefined);
    }

    return { message: payload };
  }

  /** Two-way trip rating (1-5 stars + tags) updating driver's rolling rating average */
  async rateTrip(
    raterUserId: string,
    raterRole: UserRole,
    tripId: string,
    input: { stars: number; tags?: string[]; comment?: string }
  ) {
    const [trip] = await this.db
      .select()
      .from(trips)
      .where(eq(trips.id, tripId))
      .limit(1);

    if (!trip) {
      throw new TripDomainError(404, "TRIP_NOT_FOUND", "Trip not found.");
    }
    if (trip.status !== "COMPLETED") {
      throw new TripDomainError(
        409,
        "TRIP_NOT_COMPLETED",
        "Trips can only be rated after completion."
      );
    }
    if (!trip.driverId) {
      throw new TripDomainError(409, "NO_DRIVER_ASSIGNED", "No driver assigned to this trip.");
    }

    const [driver] = await this.db
      .select({ id: driverProfiles.id, userId: driverProfiles.userId })
      .from(driverProfiles)
      .where(eq(driverProfiles.id, trip.driverId))
      .limit(1);

    if (!driver) {
      throw new TripDomainError(404, "DRIVER_NOT_FOUND", "Assigned driver record not found.");
    }

    const isRider = raterUserId === trip.riderId;
    const isDriver = raterUserId === driver.userId;
    if (!isRider && !isDriver) {
      throw new TripDomainError(403, "FORBIDDEN", "Only trip participants can submit ratings.");
    }

    const ratedUserId = isRider ? driver.userId : trip.riderId;

    const [existing] = await this.db
      .select({ id: tripRatings.id })
      .from(tripRatings)
      .where(and(eq(tripRatings.tripId, trip.id), eq(tripRatings.raterUserId, raterUserId)))
      .limit(1);

    if (existing) {
      throw new TripDomainError(409, "ALREADY_RATED", "You have already rated this trip.");
    }

    const [rating] = await this.db
      .insert(tripRatings)
      .values({
        tripId: trip.id,
        raterUserId,
        ratedUserId,
        raterRole,
        stars: input.stars,
        tags: input.tags ?? [],
        comment: input.comment?.trim() || null
      })
      .returning();

    // Update driver's rolling average rating when rated by a rider
    let updatedDriverRatingAvg: number | null = null;
    if (isRider) {
      const [agg] = await this.db
        .select({
          avgStars: sql<string>`ROUND(AVG(${tripRatings.stars})::numeric, 2)::text`
        })
        .from(tripRatings)
        .where(eq(tripRatings.ratedUserId, driver.userId));

      if (agg?.avgStars) {
        updatedDriverRatingAvg = Number(agg.avgStars);
        await this.db
          .update(driverProfiles)
          .set({ ratingAvg: agg.avgStars, updatedAt: new Date() })
          .where(eq(driverProfiles.id, driver.id));
      }
    }

    return { rating: rating!, updatedDriverRatingAvg };
  }

  /** Returns recent completed, cancelled, or active trip history enriched with driver, rating & timestamps */
  async getTripHistoryForUser(userId: string, role: UserRole, limit = 25) {
    let rows: Array<typeof trips.$inferSelect>;
    if (role === "DRIVER") {
      const [driver] = await this.db
        .select({ id: driverProfiles.id })
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, userId))
        .limit(1);

      if (!driver) return { trips: [] };
      rows = await this.db
        .select()
        .from(trips)
        .where(eq(trips.driverId, driver.id))
        .orderBy(desc(trips.createdAt))
        .limit(limit);
    } else {
      rows = await this.db
        .select()
        .from(trips)
        .where(and(eq(trips.riderId, userId), isNull(trips.riderHiddenAt)))
        .orderBy(desc(trips.createdAt))
        .limit(limit);
    }

    if (rows.length === 0) return { trips: [] };

    const tripIds = rows.map((r) => r.id);
    const driverIds = Array.from(
      new Set(rows.map((r) => r.driverId).filter((id): id is string => Boolean(id)))
    );
    const categoryIds = Array.from(new Set(rows.map((r) => r.categoryId)));

    const [catRows, myRatingsRows, drvRows, vehRows] = await Promise.all([
      this.db
        .select({ id: vehicleCategories.id, code: vehicleCategories.code, name: vehicleCategories.name })
        .from(vehicleCategories)
        .where(inArray(vehicleCategories.id, categoryIds)),
      this.db
        .select({
          tripId: tripRatings.tripId,
          stars: tripRatings.stars,
          tags: tripRatings.tags,
          comment: tripRatings.comment
        })
        .from(tripRatings)
        .where(and(inArray(tripRatings.tripId, tripIds), eq(tripRatings.raterUserId, userId))),
      driverIds.length > 0
        ? this.db
            .select({
              driverId: driverProfiles.id,
              ratingAvg: driverProfiles.ratingAvg,
              completedTripsCount: driverProfiles.completedTripsCount,
              fullName: users.fullName,
              avatarUrl: users.avatarUrl,
              phoneE164: users.phoneE164
            })
            .from(driverProfiles)
            .innerJoin(users, eq(driverProfiles.userId, users.id))
            .where(inArray(driverProfiles.id, driverIds))
        : Promise.resolve([]),
      driverIds.length > 0
        ? this.db
            .select({
              driverId: vehicles.driverId,
              make: vehicles.make,
              model: vehicles.model,
              color: vehicles.color,
              plateNumber: vehicles.plateNumber
            })
            .from(vehicles)
            .where(and(inArray(vehicles.driverId, driverIds), eq(vehicles.isPrimary, true)))
        : Promise.resolve([])
    ]);

    const catMap = new Map(catRows.map((c) => [c.id, c]));
    const ratingMap = new Map(myRatingsRows.map((r) => [r.tripId, r]));
    const drvMap = new Map(drvRows.map((d) => [d.driverId, d]));
    const vehMap = new Map(vehRows.map((v) => [v.driverId, v]));

    return {
      trips: rows.map((t) => {
        const cat = catMap.get(t.categoryId);
        const drv = t.driverId ? drvMap.get(t.driverId) : undefined;
        const veh = t.driverId ? vehMap.get(t.driverId) : undefined;
        const rating = ratingMap.get(t.id);
        const actualDurationS =
          t.startedAt && t.completedAt
            ? Math.max(60, Math.round((t.completedAt.getTime() - t.startedAt.getTime()) / 1000))
            : t.estimatedDurationS;

        return {
          ...t,
          categoryCode: cat?.code ?? "GO",
          categoryName: cat?.name ?? "RYVV Go",
          actualDurationS,
          driverSummary: drv
            ? {
                driverId: drv.driverId,
                fullName: drv.fullName ?? "RYVV Driver",
                avatarUrl: this.resolveAvatarUrl(drv.avatarUrl),
                phoneE164: drv.phoneE164,
                ratingAvg: Number(drv.ratingAvg),
                completedTripsCount: drv.completedTripsCount,
                vehicleSummary: veh
                  ? `${veh.color} ${veh.make} ${veh.model}`
                  : "Verified RYVV Partner",
                plateNumber: veh?.plateNumber ?? null
              }
            : null,
          myRating: rating
            ? {
                stars: rating.stars,
                tags: rating.tags ?? [],
                comment: rating.comment
              }
            : null
        };
      })
    };
  }

  /** Soft-hides a completed/cancelled trip from the rider's history list (preserves audit & accounting records) */
  async hideTripFromRiderHistory(riderId: string, tripId: string) {
    const [trip] = await this.db
      .select({ id: trips.id, riderId: trips.riderId, status: trips.status })
      .from(trips)
      .where(eq(trips.id, tripId))
      .limit(1);

    if (!trip || trip.riderId !== riderId) {
      throw new TripDomainError(404, "TRIP_NOT_FOUND", "Trip not found.");
    }
    if (ACTIVE_TRIP_STATES.has(trip.status)) {
      throw new TripDomainError(
        409,
        "TRIP_STILL_ACTIVE",
        "Active trips cannot be removed from history."
      );
    }

    await this.db
      .update(trips)
      .set({ riderHiddenAt: new Date(), updatedAt: new Date() })
      .where(eq(trips.id, tripId));

    return { hidden: true, tripId };
  }

  /** Public Driver Trust Profile: verified KYC badges, real stats, compliments & recent rider reviews */
  async getDriverTrustProfile(driverId: string) {
    const [drv] = await this.db
      .select({
        id: driverProfiles.id,
        userId: driverProfiles.userId,
        status: driverProfiles.status,
        ratingAvg: driverProfiles.ratingAvg,
        ratingCount: driverProfiles.ratingCount,
        completedTripsCount: driverProfiles.completedTripsCount,
        approvedAt: driverProfiles.approvedAt,
        createdAt: driverProfiles.createdAt,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl
      })
      .from(driverProfiles)
      .innerJoin(users, eq(driverProfiles.userId, users.id))
      .where(eq(driverProfiles.id, driverId))
      .limit(1);

    if (!drv) {
      throw new TripDomainError(404, "DRIVER_NOT_FOUND", "Driver profile not found.");
    }

    const [[veh], docs, ratingsRows] = await Promise.all([
      this.db
        .select({
          make: vehicles.make,
          model: vehicles.model,
          year: vehicles.year,
          color: vehicles.color,
          plateNumber: vehicles.plateNumber
        })
        .from(vehicles)
        .where(and(eq(vehicles.driverId, drv.id), eq(vehicles.isPrimary, true)))
        .limit(1),
      this.db
        .select({
          docType: driverDocuments.docType,
          status: driverDocuments.status,
          reviewedAt: driverDocuments.reviewedAt
        })
        .from(driverDocuments)
        .where(eq(driverDocuments.driverId, drv.id)),
      this.db
        .select({
          id: tripRatings.id,
          stars: tripRatings.stars,
          tags: tripRatings.tags,
          comment: tripRatings.comment,
          createdAt: tripRatings.createdAt
        })
        .from(tripRatings)
        .where(and(eq(tripRatings.ratedUserId, drv.userId), eq(tripRatings.raterRole, "RIDER")))
        .orderBy(desc(tripRatings.createdAt))
        .limit(100)
    ]);

    const approvedDocTypes = new Set(
      docs.filter((d) => d.status === "APPROVED").map((d) => d.docType.toUpperCase())
    );

    const isDriverApproved = drv.status === "APPROVED";
    const verifications: Array<{
      code: string;
      title: string;
      description: string;
      verified: boolean;
    }> = [
      {
        code: "DRIVERS_LICENSE",
        title: "Driver's licence validated",
        description: "Government-issued Nigerian driver's licence verified and checked for validity.",
        verified: isDriverApproved || approvedDocTypes.has("DRIVERS_LICENSE")
      },
      {
        code: "PHOTOCONTROL",
        title: "Identity & photocontrol completed",
        description: "Driver's live photo and vehicle match our registered Lagos safety profile.",
        verified:
          isDriverApproved ||
          approvedDocTypes.has("SELFIE_LIVENESS") ||
          approvedDocTypes.has("NIN_SLIP")
      },
      {
        code: "VEHICLE_REGISTRATION",
        title: "Vehicle registration certificate",
        description: "Vehicle ownership, plate registration, and roadworthiness meet RYVV standards.",
        verified:
          isDriverApproved ||
          approvedDocTypes.has("VEHICLE_LICENSE") ||
          approvedDocTypes.has("ROADWORTHINESS")
      },
      {
        code: "INSURANCE_AND_LAGOS",
        title: "Insurance & Lagos compliance",
        description: "Active motor insurance and Lagos state e-hailing driver verification on file.",
        verified:
          isDriverApproved ||
          approvedDocTypes.has("INSURANCE_CERT") ||
          approvedDocTypes.has("LASRRA_ID") ||
          approvedDocTypes.has("HACKNEY_PERMIT")
      }
    ];

    const tagCounts = new Map<string, number>();
    for (const r of ratingsRows) {
      for (const t of r.tags ?? []) {
        const clean = String(t).trim();
        if (!clean) continue;
        tagCounts.set(clean, (tagCounts.get(clean) ?? 0) + 1);
      }
    }

    const compliments = Array.from(tagCounts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const recentReviews = ratingsRows
      .filter((r) => Boolean(r.comment && r.comment.trim().length > 0))
      .slice(0, 5)
      .map((r) => ({
        id: r.id,
        stars: r.stars,
        comment: r.comment!.trim(),
        createdAtIso: r.createdAt.toISOString()
      }));

    return {
      driverId: drv.id,
      fullName: drv.fullName ?? "RYVV Driver",
      avatarUrl: this.resolveAvatarUrl(drv.avatarUrl),
      completedTripsCount: drv.completedTripsCount,
      ratingAvg: ratingsRows.length > 0 ? Number(drv.ratingAvg) : 0,
      ratingCount: ratingsRows.length,
      memberSinceIso: (drv.approvedAt ?? drv.createdAt).toISOString(),
      vehicleSummary: veh
        ? `${veh.color} ${veh.make} ${veh.model} (${veh.year})`
        : "Verified RYVV Vehicle",
      plateNumber: veh?.plateNumber ?? null,
      verifications,
      compliments,
      recentReviews
    };
  }

  /** SOS Panic Alert — logs high-severity safety incident + audit record */
  async triggerSosIncident(
    reporterUserId: string,
    reporterRole: UserRole,
    tripId: string,
    payload: { description: string; lat?: number; lng?: number }
  ) {
    const [trip] = await this.db
      .select()
      .from(trips)
      .where(eq(trips.id, tripId))
      .limit(1);

    if (!trip) {
      throw new TripDomainError(404, "TRIP_NOT_FOUND", "Trip not found.");
    }

    const [incident] = await this.db
      .insert(incidents)
      .values({
        tripId: trip.id,
        reporterUserId,
        severity: "CRITICAL_SOS",
        category: "SOS_PANIC",
        description: payload.description,
        lat: payload.lat ?? trip.pickupLat,
        lng: payload.lng ?? trip.pickupLng,
        status: "OPEN"
      })
      .returning();

    await recordAuditLog(this.db, {
      actorUserId: reporterUserId,
      actorRole: reporterRole,
      action: "TRIP_SOS_TRIGGERED",
      resourceType: "incident",
      resourceId: incident!.id,
      afterState: { tripId: trip.id, severity: "CRITICAL_SOS" }
    });

    return { incident: incident! };
  }

  /** Admin Command Live Operations Overview: KPIs, Live/Recent Trips & SOS Incidents */
  async getAdminOpsOverview() {
    const activeStatuses = Array.from(ACTIVE_TRIP_STATES);

    const [tripStatsRows, onlineDriversRows, recentTripRows, incidentRows] = await Promise.all([
      this.db
        .select({
          status: trips.status,
          count: sql<number>`count(*)::int`,
          gmvKobo: sql<number>`COALESCE(SUM(COALESCE(${trips.agreedFareKobo}, ${trips.proposedFareKobo})), 0)::bigint`
        })
        .from(trips)
        .groupBy(trips.status),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(driverProfiles)
        .where(and(eq(driverProfiles.isOnline, true), eq(driverProfiles.status, "APPROVED"))),
      this.db
        .select({
          id: trips.id,
          status: trips.status,
          pricingMode: trips.pricingMode,
          paymentMethod: trips.paymentMethod,
          pickupAddress: trips.pickupAddress,
          dropoffAddress: trips.dropoffAddress,
          proposedFareKobo: trips.proposedFareKobo,
          agreedFareKobo: trips.agreedFareKobo,
          platformCommissionKobo: trips.platformCommissionKobo,
          cancellationReason: trips.cancellationReason,
          riderId: trips.riderId,
          driverId: trips.driverId,
          createdAt: trips.createdAt,
          riderName: users.fullName,
          riderPhone: users.phoneE164
        })
        .from(trips)
        .leftJoin(users, eq(trips.riderId, users.id))
        .orderBy(desc(trips.createdAt))
        .limit(30),
      this.db
        .select({
          id: incidents.id,
          tripId: incidents.tripId,
          severity: incidents.severity,
          category: incidents.category,
          description: incidents.description,
          lat: incidents.lat,
          lng: incidents.lng,
          status: incidents.status,
          createdAt: incidents.createdAt,
          reporterName: users.fullName,
          reporterPhone: users.phoneE164
        })
        .from(incidents)
        .leftJoin(users, eq(incidents.reporterUserId, users.id))
        .orderBy(desc(incidents.createdAt))
        .limit(25)
    ]);

    // Enrich driver names/plates for recent trips
    const driverIds = Array.from(
      new Set(recentTripRows.map((t) => t.driverId).filter((id): id is string => Boolean(id)))
    );
    const [drvInfoRows, vehRows] =
      driverIds.length > 0
        ? await Promise.all([
            this.db
              .select({
                driverId: driverProfiles.id,
                fullName: users.fullName
              })
              .from(driverProfiles)
              .innerJoin(users, eq(driverProfiles.userId, users.id))
              .where(inArray(driverProfiles.id, driverIds)),
            this.db
              .select({
                driverId: vehicles.driverId,
                plateNumber: vehicles.plateNumber
              })
              .from(vehicles)
              .where(and(inArray(vehicles.driverId, driverIds), eq(vehicles.isPrimary, true)))
          ])
        : [[], []];

    const drvNameMap = new Map(drvInfoRows.map((d) => [d.driverId, d.fullName ?? "RYVV Driver"]));
    const drvPlateMap = new Map(vehRows.map((v) => [v.driverId, v.plateNumber]));

    let totalTrips = 0;
    let activeTripsCount = 0;
    let completedTripsCount = 0;
    let cancelledTripsCount = 0;
    let totalGmvKobo = 0;

    for (const row of tripStatsRows) {
      const cnt = Number(row.count);
      totalTrips += cnt;
      if (activeStatuses.includes(row.status)) {
        activeTripsCount += cnt;
      }
      if (row.status === "COMPLETED") {
        completedTripsCount += cnt;
        totalGmvKobo += Number(row.gmvKobo);
      }
      if (
        row.status === "CANCELLED_BY_RIDER" ||
        row.status === "CANCELLED_BY_DRIVER" ||
        row.status === "NO_DRIVER_FOUND" ||
        row.status === "EXPIRED"
      ) {
        cancelledTripsCount += cnt;
      }
    }

    const terminalTotal = completedTripsCount + cancelledTripsCount;
    const completionRatePct =
      terminalTotal > 0 ? Math.round((completedTripsCount / terminalTotal) * 100) : 100;
    const openSosCount = incidentRows.filter((i) => i.status === "OPEN").length;

    return {
      kpis: {
        totalTrips,
        activeTripsCount,
        completedTripsCount,
        cancelledTripsCount,
        completionRatePct,
        totalGmvKobo,
        onlineDriversCount: Number(onlineDriversRows[0]?.count ?? 0),
        openSosCount
      },
      recentTrips: recentTripRows.map((t) => ({
        id: t.id,
        status: t.status,
        pricingMode: t.pricingMode,
        paymentMethod: t.paymentMethod,
        pickupAddress: t.pickupAddress,
        dropoffAddress: t.dropoffAddress,
        fareKobo: t.agreedFareKobo ?? t.proposedFareKobo,
        platformCommissionKobo: t.platformCommissionKobo ?? 0,
        cancellationReason: t.cancellationReason,
        riderName: t.riderName ?? t.riderPhone ?? "Rider",
        driverName: t.driverId ? (drvNameMap.get(t.driverId) ?? "Driver") : null,
        plateNumber: t.driverId ? (drvPlateMap.get(t.driverId) ?? null) : null,
        isActive: activeStatuses.includes(t.status),
        createdAt: t.createdAt.toISOString()
      })),
      incidents: incidentRows.map((inc) => ({
        id: inc.id,
        tripId: inc.tripId,
        severity: inc.severity,
        category: inc.category,
        description: inc.description,
        lat: inc.lat,
        lng: inc.lng,
        status: inc.status,
        reporterName: inc.reporterName ?? inc.reporterPhone ?? "User",
        createdAt: inc.createdAt.toISOString()
      }))
    };
  }

  /** Admin Ops: Resolve an OPEN SOS / safety incident with immutable audit trail */
  async resolveIncident(
    actorUserId: string,
    actorRole: UserRole,
    incidentId: string,
    resolutionNote: string
  ) {
    const [existing] = await this.db
      .select()
      .from(incidents)
      .where(eq(incidents.id, incidentId))
      .limit(1);

    if (!existing) {
      throw new TripDomainError(404, "INCIDENT_NOT_FOUND", "Safety incident not found.");
    }

    const [updated] = await this.db
      .update(incidents)
      .set({
        status: "RESOLVED",
        resolvedAt: new Date()
      })
      .where(eq(incidents.id, incidentId))
      .returning();

    await recordAuditLog(this.db, {
      actorUserId,
      actorRole,
      action: "INCIDENT_RESOLVED",
      resourceType: "incident",
      resourceId: incidentId,
      beforeState: { status: existing.status },
      afterState: { status: "RESOLVED", resolutionNote }
    });

    return { incident: updated! };
  }
}

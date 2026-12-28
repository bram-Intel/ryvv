import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import {
  createDbConnection,
  driverProfiles,
  eq,
  runMigrations,
  seedDatabase,
  serviceZones,
  tripOffers,
  trips,
  users,
  vehicleCategories,
  vehicles
} from "@ryvv/db";
import { buildApp } from "./app.js";

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgresql://ryvv:ryvv_dev_password@localhost:5432/ryvv_dev";

async function loginAs(
  app: FastifyInstance,
  email: string,
  intendedRole: "RIDER" | "DRIVER",
  fullName: string
) {
  const reqRes = await app.inject({
    method: "POST",
    url: "/v1/auth/otp/request",
    payload: { channel: "EMAIL", email }
  });
  const { devOtpCode } = reqRes.json() as { devOtpCode: string };
  const verRes = await app.inject({
    method: "POST",
    url: "/v1/auth/otp/verify",
    payload: { channel: "EMAIL", email, code: devOtpCode, intendedRole, fullName }
  });
  return verRes.json() as { accessToken: string; user: { id: string } };
}

describe("Booking Sheet & Rejection Audit — Server Guards (B3, B4, B6, B7, B8, B10, B12)", () => {
  let app: FastifyInstance;
  let riderToken: string;
  let rider2Token: string;
  let driverToken: string;
  let driverProfileId: string;
  let economyCatId: string;

  const lekki = { lat: 6.4474, lng: 3.4723, address: "Lekki Phase 1 Gate, Lagos" };
  const vi = { lat: 6.4281, lng: 3.4219, address: "Adeola Odeku Street, VI, Lagos" };
  const abuja = { lat: 9.0765, lng: 7.4796, address: "Wuse II, Abuja" };

  beforeAll(async () => {
    await runMigrations(DATABASE_URL);
    await seedDatabase(DATABASE_URL);
    app = buildApp({ envOverrides: { NODE_ENV: "test", DATABASE_URL } });
    await app.ready();

    const suffix = Date.now();
    const rider = await loginAs(app, `audit-rider-${suffix}@ryvv.test`, "RIDER", "Audit Rider");
    riderToken = rider.accessToken;
    const rider2 = await loginAs(app, `audit-rider2-${suffix}@ryvv.test`, "RIDER", "Audit Rider 2");
    rider2Token = rider2.accessToken;

    const driver = await loginAs(app, `audit-driver-${suffix}@ryvv.test`, "DRIVER", "Audit Driver");
    driverToken = driver.accessToken;

    const conn = createDbConnection(DATABASE_URL);
    try {
      const [lagos] = await conn.db
        .select()
        .from(serviceZones)
        .where(eq(serviceZones.slug, "lagos"))
        .limit(1);
      const [eco] = await conn.db
        .select()
        .from(vehicleCategories)
        .where(eq(vehicleCategories.zoneId, lagos!.id))
        .limit(1);
      // Pick ECONOMY specifically
      const cats = await conn.db
        .select()
        .from(vehicleCategories)
        .where(eq(vehicleCategories.zoneId, lagos!.id));
      economyCatId = (cats.find((c) => c.code === "ECONOMY") ?? eco)!.id;

      const [dp] = await conn.db
        .insert(driverProfiles)
        .values({
          userId: driver.user.id,
          zoneId: lagos!.id,
          status: "APPROVED",
          isOnline: true
        })
        .returning();
      driverProfileId = dp!.id;

      await conn.db.insert(vehicles).values({
        driverId: driverProfileId,
        categoryId: economyCatId,
        make: "Toyota",
        model: "Corolla",
        year: 2019,
        color: "Silver",
        plateNumber: `AUD-${String(suffix).slice(-4)}`,
        isPrimary: true
      });
    } finally {
      await conn.close();
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it("B7: rejects identical/too-close pickup & dropoff (< 200m) and out-of-zone dropoffs", async () => {
    const sameEst = await app.inject({
      method: "POST",
      url: "/v1/trips/estimate",
      payload: { pickup: lekki, dropoff: lekki }
    });
    expect(sameEst.statusCode).toBe(400);
    expect(sameEst.json().error.code).toBe("PICKUP_DROPOFF_TOO_CLOSE");

    const sameTrip = await app.inject({
      method: "POST",
      url: "/v1/trips",
      headers: { Authorization: `Bearer ${riderToken}` },
      payload: {
        idempotencyKey: crypto.randomUUID(),
        vehicleCategoryId: economyCatId,
        pickup: lekki,
        dropoff: lekki,
        paymentMethod: "CASH"
      }
    });
    expect(sameTrip.statusCode).toBe(400);
    expect(sameTrip.json().error.code).toBe("PICKUP_DROPOFF_TOO_CLOSE");

    const outOfZone = await app.inject({
      method: "POST",
      url: "/v1/trips/estimate",
      payload: { pickup: lekki, dropoff: abuja }
    });
    expect(outOfZone.statusCode).toBe(404);
    expect(outOfZone.json().error.code).toBe("DROPOFF_OUTSIDE_SERVICE_AREA");
  });

  it("B3 & B4: estimate & createTrip bounds match, and bids above 2.5x ceiling are rejected", async () => {
    const estRes = await app.inject({
      method: "POST",
      url: "/v1/trips/estimate",
      payload: { pickup: lekki, dropoff: vi }
    });
    expect(estRes.statusCode).toBe(200);
    const estBody = estRes.json() as {
      estimates: Array<{
        categoryId: string;
        recommendedFareKobo: number;
        minBidFareKobo: number;
        maxBidFareKobo: number;
      }>;
    };
    const eco = estBody.estimates.find((e) => e.categoryId === economyCatId)!;
    expect(eco.maxBidFareKobo).toBeGreaterThan(eco.recommendedFareKobo);

    // Above 2.5x ceiling must fail
    const tooHigh = await app.inject({
      method: "POST",
      url: "/v1/trips",
      headers: { Authorization: `Bearer ${riderToken}` },
      payload: {
        idempotencyKey: crypto.randomUUID(),
        vehicleCategoryId: economyCatId,
        pickup: lekki,
        dropoff: vi,
        paymentMethod: "CASH",
        proposedFareKobo: eco.maxBidFareKobo + 20_000
      }
    });
    expect(tooHigh.statusCode).toBe(400);
    expect(tooHigh.json().error.code).toBe("INVALID_BID_CEILING");

    // Exact minBidFareKobo from estimate must succeed (B3 parity!)
    const key = crypto.randomUUID();
    const okTrip = await app.inject({
      method: "POST",
      url: "/v1/trips",
      headers: { Authorization: `Bearer ${riderToken}` },
      payload: {
        idempotencyKey: key,
        vehicleCategoryId: economyCatId,
        pickup: lekki,
        dropoff: vi,
        paymentMethod: "CARD",
        proposedFareKobo: eco.minBidFareKobo
      }
    });
    expect(okTrip.statusCode).toBe(201);
    const created = okTrip.json().trip as {
      id: string;
      riderBookingFeeKobo: number;
      proposedFareKobo: number;
    };
    // B8: CARD persists ₦150 fee server-side at creation time
    expect(created.riderBookingFeeKobo).toBe(15_000);
    expect(created.proposedFareKobo).toBe(eco.minBidFareKobo);

    // B6: Same idempotency key replays 200; different key while active fails 409 ACTIVE_TRIP_EXISTS
    const replay = await app.inject({
      method: "POST",
      url: "/v1/trips",
      headers: { Authorization: `Bearer ${riderToken}` },
      payload: {
        idempotencyKey: key,
        vehicleCategoryId: economyCatId,
        pickup: lekki,
        dropoff: vi,
        paymentMethod: "CARD",
        proposedFareKobo: eco.minBidFareKobo
      }
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json().idempotentReplay).toBe(true);

    const dupTrip = await app.inject({
      method: "POST",
      url: "/v1/trips",
      headers: { Authorization: `Bearer ${riderToken}` },
      payload: {
        idempotencyKey: crypto.randomUUID(),
        vehicleCategoryId: economyCatId,
        pickup: lekki,
        dropoff: vi,
        paymentMethod: "CASH",
        proposedFareKobo: eco.recommendedFareKobo
      }
    });
    expect(dupTrip.statusCode).toBe(409);
    expect(dupTrip.json().error.code).toBe("ACTIVE_TRIP_EXISTS");

    // B12 (Rider offer rejection + 1 revised offer + max 2 offers per driver)
    const offer1 = await app.inject({
      method: "POST",
      url: `/v1/trips/${created.id}/offers`,
      headers: { Authorization: `Bearer ${driverToken}` },
      payload: {
        idempotencyKey: crypto.randomUUID(),
        offeredFareKobo: eco.recommendedFareKobo + 100_000,
        etaSeconds: 240
      }
    });
    expect(offer1.statusCode).toBe(201);
    const offer1Id = offer1.json().offer.id as string;

    const reject1 = await app.inject({
      method: "POST",
      url: `/v1/trips/${created.id}/offers/${offer1Id}/reject`,
      headers: { Authorization: `Bearer ${riderToken}` }
    });
    expect(reject1.statusCode).toBe(200);
    expect(reject1.json().offer.status).toBe("REJECTED");

    // Driver sends revised lower offer (2nd offer allowed!)
    const offer2 = await app.inject({
      method: "POST",
      url: `/v1/trips/${created.id}/offers`,
      headers: { Authorization: `Bearer ${driverToken}` },
      payload: {
        idempotencyKey: crypto.randomUUID(),
        offeredFareKobo: eco.recommendedFareKobo,
        etaSeconds: 220
      }
    });
    expect(offer2.statusCode).toBe(201);
    const offer2Id = offer2.json().offer.id as string;

    await app.inject({
      method: "POST",
      url: `/v1/trips/${created.id}/offers/${offer2Id}/reject`,
      headers: { Authorization: `Bearer ${riderToken}` }
    });

    // 3rd offer by same driver on same trip is blocked
    const offer3 = await app.inject({
      method: "POST",
      url: `/v1/trips/${created.id}/offers`,
      headers: { Authorization: `Bearer ${driverToken}` },
      payload: {
        idempotencyKey: crypto.randomUUID(),
        offeredFareKobo: eco.minBidFareKobo,
        etaSeconds: 200
      }
    });
    expect(offer3.statusCode).toBe(409);
    expect(offer3.json().error.code).toBe("MAX_OFFERS_PER_TRIP_REACHED");

    // B12 (Driver declines ride -> hidden permanently from openRequests)
    // Verify with a fresh trip when driver has not yet declined
    const beforeDecline = await app.inject({
      method: "GET",
      url: "/v1/trips/active",
      headers: { Authorization: `Bearer ${driverToken}` }
    });
    const openBefore = (beforeDecline.json().openRequests ?? []) as Array<{ tripId: string }>;
    expect(openBefore.some((r) => r.tripId === created.id)).toBe(true);

    const declineRes = await app.inject({
      method: "POST",
      url: `/v1/trips/${created.id}/decline`,
      headers: { Authorization: `Bearer ${driverToken}` }
    });
    expect(declineRes.statusCode).toBe(200);
    expect(declineRes.json().declined).toBe(true);

    const afterDecline = await app.inject({
      method: "GET",
      url: "/v1/trips/active",
      headers: { Authorization: `Bearer ${driverToken}` }
    });
    const openAfter = (afterDecline.json().openRequests ?? []) as Array<{ tripId: string }>;
    expect(openAfter.some((r) => r.tripId === created.id)).toBe(false);

    // Clean up active trip by cancelling
    const cancelRes = await app.inject({
      method: "POST",
      url: `/v1/trips/${created.id}/cancel`,
      headers: { Authorization: `Bearer ${riderToken}` },
      payload: { reason: "Audit cleanup" }
    });
    expect(cancelRes.statusCode).toBe(200);
  });

  it("B10: sweepExpiredTripsAndOffers expires stale offers and unmatched 3-min trips", async () => {
    const createRes = await app.inject({
      method: "POST",
      url: "/v1/trips",
      headers: { Authorization: `Bearer ${rider2Token}` },
      payload: {
        idempotencyKey: crypto.randomUUID(),
        vehicleCategoryId: economyCatId,
        pickup: lekki,
        dropoff: vi,
        paymentMethod: "CASH"
      }
    });
    expect(createRes.statusCode).toBe(201);
    const tripId = createRes.json().trip.id as string;

    // Backdate trip by 4 minutes and verify an inserted expired offer gets swept
    const conn = createDbConnection(DATABASE_URL);
    try {
      const past = new Date(Date.now() - 240_000);
      await conn.db.update(trips).set({ createdAt: past }).where(eq(trips.id, tripId));
      await conn.db.insert(tripOffers).values({
        idempotencyKey: crypto.randomUUID(),
        tripId,
        driverId: driverProfileId,
        offeredFareKobo: 400_000,
        etaSeconds: 180,
        status: "PENDING",
        expiresAt: past
      });

      const { Redis } = await import("ioredis");
      const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");
      try {
        const { GeoMatchingService } = await import("./modules/geo/geo-service.js");
        const { TripService } = await import("./modules/rides/trip-service.js");
        const noopRealtime = {
          emitTripStateUpdate: () => undefined,
          emitDriverTripRequest: () => undefined,
          emitTripOfferReceived: () => undefined,
          emitTripOfferExpired: () => undefined,
          emitTripOfferRejected: () => undefined,
          emitDriverLocation: () => undefined,
          emitTripChatMessage: () => undefined
        };
        const svc = new TripService(
          conn.db,
          redis,
          new GeoMatchingService(redis),
          noopRealtime as never
        );
        const swept = await svc.sweepExpiredTripsAndOffers();
        expect(swept.expiredOffersCount).toBeGreaterThanOrEqual(1);
        expect(swept.expiredTripsCount).toBeGreaterThanOrEqual(1);

        const [afterTrip] = await conn.db.select().from(trips).where(eq(trips.id, tripId)).limit(1);
        expect(afterTrip?.status).toBe("EXPIRED");
      } finally {
        await redis.quit();
      }
    } finally {
      await conn.close();
    }
  });
});

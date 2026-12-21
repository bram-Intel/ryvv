import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDbConnection,
  driverProfiles,
  eq,
  runMigrations,
  seedDatabase,
  serviceZones,
  tripOffers
} from "@ryvv/db";
import { io as createSocketClient, type Socket } from "socket.io-client";
import { buildApp } from "./app.js";

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgresql://ryvv:ryvv_dev_password@localhost:5432/ryvv_dev";
const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

interface TestActor {
  token: string;
  userId: string;
  driverId?: string;
}

describe("Phase 3 Live Integration (Dual-Mode Fixed + inDrive Bidding, Socket.IO, Concurrency Locks & Auto-Redispatch)", () => {
  const app = buildApp({
    envOverrides: {
      NODE_ENV: "test",
      DATABASE_URL,
      REDIS_URL,
      OTP_DEV_BYPASS: true
    },
    connectInfra: true
  });

  let baseUrl = "";
  let adminToken = "";
  let lagosZoneId = "";
  let economyCategoryId = "";
  let rider: TestActor;
  const drivers: TestActor[] = [];

  async function loginViaEmailOtp(email: string, role: "RIDER" | "DRIVER" = "RIDER"): Promise<TestActor> {
    const req = await app.inject({
      method: "POST",
      url: "/v1/auth/otp/request",
      payload: { channel: "EMAIL", email }
    });
    const code = req.json<{ devOtpCode: string }>().devOtpCode;
    const verify = await app.inject({
      method: "POST",
      url: "/v1/auth/otp/verify",
      payload: {
        channel: "EMAIL",
        email,
        code,
        fullName: `${role} ${email.split("@")[0]}`,
        intendedRole: role
      }
    });
    const body = verify.json<{ accessToken: string; user: { id: string } }>();
    return { token: body.accessToken, userId: body.user.id };
  }

  async function createApprovedOnlineLagosDriver(index: number): Promise<TestActor> {
    const actor = await loginViaEmailOtp(`p3-drv-${Date.now()}-${index}@ryvv.test`, "DRIVER");
    const plate = `KJA-${Math.floor(10000 + Math.random() * 89999)}`;

    const onboard = await app.inject({
      method: "POST",
      url: "/v1/drivers/onboarding",
      headers: { authorization: `Bearer ${actor.token}` },
      payload: {
        zoneSlug: "lagos",
        vehicleCategoryCode: "ECONOMY",
        vehicle: {
          make: "Toyota",
          model: "Camry",
          year: 2022,
          color: "Blue",
          plateNumber: plate,
          engineCc: 2000
        }
      }
    });
    expect(onboard.statusCode).toBe(201);
    const driverId = onboard.json<{ driver: { id: string } }>().driver.id;

    // Directly mark APPROVED in DB for concise test setup (full KYC flow already verified in Phase 2)
    const conn = createDbConnection(DATABASE_URL, { maxConnections: 1 });
    try {
      await conn.db
        .update(driverProfiles)
        .set({ status: "APPROVED", approvedAt: new Date() })
        .where(eq(driverProfiles.id, driverId));
    } finally {
      await conn.close();
    }

    // Go online near Lekki Phase 1
    const online = await app.inject({
      method: "PATCH",
      url: "/v1/drivers/availability",
      headers: { authorization: `Bearer ${actor.token}` },
      payload: {
        online: true,
        lat: 6.4474 + index * 0.0005,
        lng: 3.4723 + index * 0.0005
      }
    });
    expect(online.statusCode).toBe(200);

    return { ...actor, driverId };
  }

  function waitForSocketEvent<T>(socket: Socket, event: string, timeoutMs = 5_000): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timed out waiting for socket event '${event}'`));
      }, timeoutMs);
      socket.once(event, (payload: T) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });
  }

  beforeAll(async () => {
    await runMigrations(DATABASE_URL);
    await seedDatabase(DATABASE_URL);
    await app.listen({ port: 0, host: "127.0.0.1" });
    const addr = app.server.address();
    const port = typeof addr === "object" && addr ? addr.port : 4000;
    baseUrl = `http://127.0.0.1:${port}`;

    adminToken = (await loginViaEmailOtp("admin@ryvv.app")).token;
    rider = await loginViaEmailOtp(`p3-rider-${Date.now()}@ryvv.test`, "RIDER");

    const lagosRes = await app.inject({
      method: "GET",
      url: "/v1/zones/resolve?lat=6.4474&lng=3.4723"
    });
    const lagosBody = lagosRes.json<{
      zone: { id: string };
      categories: Array<{ id: string; code: string }>;
    }>();
    lagosZoneId = lagosBody.zone.id;
    economyCategoryId = lagosBody.categories.find((c) => c.code === "ECONOMY")!.id;

    // Ensure Lagos starts in BIDDING mode
    await app.inject({
      method: "PATCH",
      url: `/v1/admin/zones/${lagosZoneId}/pricing-mode`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { pricingMode: "BIDDING" }
    });

    // Provision 5 approved online drivers in Lekki
    for (let i = 0; i < 5; i++) {
      drivers.push(await createApprovedOnlineLagosDriver(i));
    }
  });

  afterAll(async () => {
    // Restore Lagos to BIDDING mode
    if (lagosZoneId) {
      const conn = createDbConnection(DATABASE_URL, { maxConnections: 1 });
      try {
        await conn.db
          .update(serviceZones)
          .set({ pricingMode: "BIDDING" })
          .where(eq(serviceZones.id, lagosZoneId));
      } finally {
        await conn.close();
      }
    }
    await app.close();
  });

  it("completes full inDrive BIDDING flow over live Socket.IO with PIN verification, offline resync & SOS", async () => {
    const riderSocket = createSocketClient(baseUrl, {
      auth: { token: rider.token },
      transports: ["websocket"]
    });
    const driver0Socket = createSocketClient(baseUrl, {
      auth: { token: drivers[0]!.token },
      transports: ["websocket"]
    });

    await Promise.all([
      waitForSocketEvent(riderSocket, "connect"),
      waitForSocketEvent(driver0Socket, "connect")
    ]);

    try {
      // 1. Estimate Lekki -> Victoria Island
      const estRes = await app.inject({
        method: "POST",
        url: "/v1/trips/estimate",
        payload: {
          pickup: { lat: 6.4474, lng: 3.4723 },
          dropoff: { lat: 6.4281, lng: 3.4219 }
        }
      });
      expect(estRes.statusCode).toBe(200);
      const est = estRes.json<{
        estimates: Array<{
          categoryId: string;
          pricingMode: string;
          recommendedFareKobo: number;
          minBidFareKobo: number;
        }>;
      }>();
      const econEst = est.estimates.find((e) => e.categoryId === economyCategoryId)!;
      expect(econEst.pricingMode).toBe("BIDDING");

      // 2. Listen for live driver:trip:request on Driver 0's socket
      const driverRequestPromise = waitForSocketEvent<{ tripId: string }>(
        driver0Socket,
        "driver:trip:request"
      );

      const tripKey = crypto.randomUUID();
      const createRes = await app.inject({
        method: "POST",
        url: "/v1/trips",
        headers: { authorization: `Bearer ${rider.token}` },
        payload: {
          idempotencyKey: tripKey,
          vehicleCategoryId: economyCategoryId,
          pickup: { lat: 6.4474, lng: 3.4723, address: "Lekki Phase 1 Gate" },
          dropoff: { lat: 6.4281, lng: 3.4219, address: "Adeola Odeku, VI" },
          paymentMethod: "CASH",
          proposedFareKobo: econEst.recommendedFareKobo
        }
      });
      expect(createRes.statusCode).toBe(201);
      const { trip } = createRes.json<{
        trip: { id: string; status: string; pickupPin: string };
      }>();
      expect(trip.status).toBe("BIDDING_OPEN");

      // Idempotent retry returns exact same trip with 200
      const replayRes = await app.inject({
        method: "POST",
        url: "/v1/trips",
        headers: { authorization: `Bearer ${rider.token}` },
        payload: {
          idempotencyKey: tripKey,
          vehicleCategoryId: economyCategoryId,
          pickup: { lat: 6.4474, lng: 3.4723, address: "Lekki Phase 1 Gate" },
          dropoff: { lat: 6.4281, lng: 3.4219, address: "Adeola Odeku, VI" },
          paymentMethod: "CASH",
          proposedFareKobo: econEst.recommendedFareKobo
        }
      });
      expect(replayRes.statusCode).toBe(200);
      expect(replayRes.json<{ trip: { id: string } }>().trip.id).toBe(trip.id);

      const liveReq = await driverRequestPromise;
      expect(liveReq.tripId).toBe(trip.id);

      // 3. Driver 0 and Driver 1 both submit counter-offers; Rider receives live offer over WebSocket
      const liveOfferPromise = waitForSocketEvent<{ offerId: string; offeredFareKobo: number }>(
        riderSocket,
        "trip:offer:received"
      );

      const offer0Res = await app.inject({
        method: "POST",
        url: `/v1/trips/${trip.id}/offers`,
        headers: { authorization: `Bearer ${drivers[0]!.token}` },
        payload: {
          idempotencyKey: crypto.randomUUID(),
          offeredFareKobo: econEst.recommendedFareKobo + 20_000,
          etaSeconds: 240
        }
      });
      expect(offer0Res.statusCode).toBe(201);
      const offer0Id = offer0Res.json<{ offer: { id: string } }>().offer.id;

      const liveOffer = await liveOfferPromise;
      expect(liveOffer.offerId).toBe(offer0Id);

      const offer1Res = await app.inject({
        method: "POST",
        url: `/v1/trips/${trip.id}/offers`,
        headers: { authorization: `Bearer ${drivers[1]!.token}` },
        payload: {
          idempotencyKey: crypto.randomUUID(),
          offeredFareKobo: econEst.recommendedFareKobo,
          etaSeconds: 180
        }
      });
      expect(offer1Res.statusCode).toBe(201);
      const offer1Id = offer1Res.json<{ offer: { id: string } }>().offer.id;

      // 4. Rider accepts Driver 1's lower offer -> Driver 0's offer auto-rejected!
      const acceptRes = await app.inject({
        method: "POST",
        url: `/v1/trips/${trip.id}/offers/${offer1Id}/accept`,
        headers: { authorization: `Bearer ${rider.token}` },
        payload: { idempotencyKey: crypto.randomUUID() }
      });
      expect(acceptRes.statusCode).toBe(200);
      expect(acceptRes.json<{ trip: { status: string; driverId: string } }>().trip.driverId).toBe(
        drivers[1]!.driverId
      );

      const conn = createDbConnection(DATABASE_URL, { maxConnections: 1 });
      try {
        const [rejectedOffer] = await conn.db
          .select({ status: tripOffers.status })
          .from(tripOffers)
          .where(eq(tripOffers.id, offer0Id))
          .limit(1);
        expect(rejectedOffer?.status).toBe("REJECTED");
      } finally {
        await conn.close();
      }

      // 5. Driver arrives -> wrong PIN rejected -> valid PIN starts trip -> offline resync -> SOS -> complete
      const arrive = await app.inject({
        method: "POST",
        url: `/v1/trips/${trip.id}/arrive`,
        headers: { authorization: `Bearer ${drivers[1]!.token}` }
      });
      expect(arrive.statusCode).toBe(200);

      const wrongPin = trip.pickupPin === "0000" ? "9999" : "0000";
      const badStart = await app.inject({
        method: "POST",
        url: `/v1/trips/${trip.id}/start`,
        headers: { authorization: `Bearer ${drivers[1]!.token}` },
        payload: { pickupPin: wrongPin }
      });
      expect(badStart.statusCode).toBe(400);

      const goodStart = await app.inject({
        method: "POST",
        url: `/v1/trips/${trip.id}/start`,
        headers: { authorization: `Bearer ${drivers[1]!.token}` },
        payload: { pickupPin: trip.pickupPin }
      });
      expect(goodStart.statusCode).toBe(200);

      // Offline reconnect reconciliation check
      const activeSync = await app.inject({
        method: "GET",
        url: "/v1/trips/active",
        headers: { authorization: `Bearer ${rider.token}` }
      });
      expect(activeSync.statusCode).toBe(200);
      expect(activeSync.json<{ activeTrip: { id: string; status: string } }>().activeTrip.status).toBe(
        "IN_PROGRESS"
      );

      // SOS Panic check
      const sos = await app.inject({
        method: "POST",
        url: `/v1/trips/${trip.id}/sos`,
        headers: { authorization: `Bearer ${rider.token}` },
        payload: { description: "Test SOS alert on Lekki-Ikoyi link bridge" }
      });
      expect(sos.statusCode).toBe(201);

      // Complete trip and verify exact integer-kobo invariant
      const complete = await app.inject({
        method: "POST",
        url: `/v1/trips/${trip.id}/complete`,
        headers: { authorization: `Bearer ${drivers[1]!.token}` }
      });
      expect(complete.statusCode).toBe(200);
      const doneTrip = complete.json<{
        trip: {
          status: string;
          finalFareKobo: number;
          platformCommissionKobo: number;
          stateLevyKobo: number;
          driverNetKobo: number;
        };
      }>().trip;
      expect(doneTrip.status).toBe("COMPLETED");
      expect(doneTrip.stateLevyKobo).toBe(2_000); // Lagos ₦20 levy
      expect(
        doneTrip.driverNetKobo + doneTrip.platformCommissionKobo + doneTrip.stateLevyKobo
      ).toBe(doneTrip.finalFareKobo);
    } finally {
      riderSocket.disconnect();
      driver0Socket.disconnect();
    }
  });

  it("prevents double-assignment when 5 drivers race to accept a FIXED trip simultaneously, and auto-redispatches on driver cancel", async () => {
    // Admin switches Lagos live to FIXED (Bolt/Uber mode)
    const toggle = await app.inject({
      method: "PATCH",
      url: `/v1/admin/zones/${lagosZoneId}/pricing-mode`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { pricingMode: "FIXED" }
    });
    expect(toggle.statusCode).toBe(200);

    const createRes = await app.inject({
      method: "POST",
      url: "/v1/trips",
      headers: { authorization: `Bearer ${rider.token}` },
      payload: {
        idempotencyKey: crypto.randomUUID(),
        vehicleCategoryId: economyCategoryId,
        pickup: { lat: 6.4474, lng: 3.4723, address: "Lekki Phase 1" },
        dropoff: { lat: 6.4281, lng: 3.4219, address: "Victoria Island" },
        paymentMethod: "CARD"
      }
    });
    expect(createRes.statusCode).toBe(201);
    const tripId = createRes.json<{ trip: { id: string; status: string } }>().trip.id;
    expect(createRes.json<{ trip: { status: string } }>().trip.status).toBe("DISPATCHING");

    // 5 drivers fire accept at the EXACT SAME MILLISECOND
    const raceResults = await Promise.all(
      drivers.map((drv) =>
        app.inject({
          method: "POST",
          url: `/v1/trips/${tripId}/accept`,
          headers: { authorization: `Bearer ${drv.token}` }
        })
      )
    );

    const winners = raceResults.filter((r) => r.statusCode === 200);
    const conflicts = raceResults.filter((r) => r.statusCode === 409);

    expect(winners).toHaveLength(1);
    expect(conflicts).toHaveLength(4);

    // Winning driver cancels before arrival -> automatic REDISPATCHING -> DISPATCHING
    const winningDriverId = winners[0]!.json<{ trip: { driverId: string } }>().trip.driverId;
    const winningDriver = drivers.find((d) => d.driverId === winningDriverId)!;
    const backupDriver = drivers.find((d) => d.driverId !== winningDriverId)!;

    const cancelRes = await app.inject({
      method: "POST",
      url: `/v1/trips/${tripId}/cancel`,
      headers: { authorization: `Bearer ${winningDriver.token}` },
      payload: { reason: "Flat tire near Admiralty Way" }
    });
    expect(cancelRes.statusCode).toBe(200);
    const cancelBody = cancelRes.json<{
      redispatched: boolean;
      trip: { status: string; driverId: string | null };
    }>();
    expect(cancelBody.redispatched).toBe(true);
    expect(cancelBody.trip.status).toBe("DISPATCHING");
    expect(cancelBody.trip.driverId).toBeNull();

    // Backup driver smoothly claims the auto-redispatched ride
    const reclaimed = await app.inject({
      method: "POST",
      url: `/v1/trips/${tripId}/accept`,
      headers: { authorization: `Bearer ${backupDriver.token}` }
    });
    expect(reclaimed.statusCode).toBe(200);
    expect(reclaimed.json<{ trip: { driverId: string } }>().trip.driverId).toBe(
      backupDriver.driverId
    );
  });
});

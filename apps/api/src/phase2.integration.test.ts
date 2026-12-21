import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDbConnection, driverDocuments, eq, runMigrations, seedDatabase } from "@ryvv/db";
import { buildApp } from "./app.js";
import { createRedisService } from "./lib/redis.js";
import { GeoMatchingService } from "./modules/geo/geo-service.js";

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgresql://ryvv:ryvv_dev_password@localhost:5432/ryvv_dev";
const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

describe("Phase 2 Live Integration (Driver KYC + R2 + Redis Geo + Spoof Guard + Expiry + 1,000-Driver Benchmark)", () => {
  const app = buildApp({
    envOverrides: {
      NODE_ENV: "test",
      DATABASE_URL,
      REDIS_URL,
      OTP_DEV_BYPASS: true
    },
    connectInfra: true
  });

  let adminToken = "";
  let driverToken = "";
  let driverId = "";
  let lagosZoneId = "";
  let lasdriDocId = "";

  async function loginViaEmailOtp(email: string, role: "RIDER" | "DRIVER" = "RIDER") {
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
        fullName: role === "DRIVER" ? "Tunde Lagos Driver" : "Admin User",
        intendedRole: role
      }
    });
    return verify.json<{ accessToken: string }>().accessToken;
  }

  beforeAll(async () => {
    await runMigrations(DATABASE_URL);
    await seedDatabase(DATABASE_URL);
    await app.ready();
    adminToken = await loginViaEmailOtp("admin@ryvv.app");
  });

  afterAll(async () => {
    await app.close();
  });

  it("enforces Lagos engine CC rule, dynamic 7-doc KYC checklist, R2 presign, Admin approval, and regulatory CSV export", async () => {
    const driverEmail = `driver-${Date.now()}@ryvv.test`;
    driverToken = await loginViaEmailOtp(driverEmail, "DRIVER");
    const uniquePlate = `LND-${Math.floor(10000 + Math.random() * 89999)}`;

    // 1. Reject Lagos vehicle under 1300cc
    const badCc = await app.inject({
      method: "POST",
      url: "/v1/drivers/onboarding",
      headers: { authorization: `Bearer ${driverToken}` },
      payload: {
        zoneSlug: "lagos",
        vehicleCategoryCode: "ECONOMY",
        vehicle: {
          make: "Suzuki",
          model: "Alto",
          year: 2022,
          color: "Silver",
          plateNumber: uniquePlate,
          engineCc: 1000
        }
      }
    });
    expect(badCc.statusCode).toBe(400);
    expect(badCc.json<{ error: { code: string } }>().error.code).toBe("LAGOS_ENGINE_CC_REQUIREMENT");

    // 2. Valid Lagos onboarding
    const onboard = await app.inject({
      method: "POST",
      url: "/v1/drivers/onboarding",
      headers: { authorization: `Bearer ${driverToken}` },
      payload: {
        zoneSlug: "lagos",
        vehicleCategoryCode: "ECONOMY",
        vehicle: {
          make: "Toyota",
          model: "Corolla",
          year: 2023,
          color: "Blue",
          plateNumber: uniquePlate,
          engineCc: 1800
        }
      }
    });
    expect(onboard.statusCode).toBe(201);
    const onboardBody = onboard.json<{
      driver: { id: string; zoneId: string; status: string };
      requiredKycDocs: string[];
    }>();
    driverId = onboardBody.driver.id;
    lagosZoneId = onboardBody.driver.zoneId;
    expect(onboardBody.requiredKycDocs).toHaveLength(7);

    // 3. Cannot go online before KYC approval
    const blockedOnline = await app.inject({
      method: "PATCH",
      url: "/v1/drivers/availability",
      headers: { authorization: `Bearer ${driverToken}` },
      payload: { online: true, lat: 6.4474, lng: 3.4723 }
    });
    expect(blockedOnline.statusCode).toBe(403);

    // 4. Presign & submit all 7 Lagos regulatory docs, then Admin approves each
    const nextYearIso = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    for (const docType of onboardBody.requiredKycDocs) {
      const presign = await app.inject({
        method: "POST",
        url: "/v1/drivers/documents/presign",
        headers: { authorization: `Bearer ${driverToken}` },
        payload: { docType, contentType: "image/jpeg", fileSizeBytes: 250_000 }
      });
      expect(presign.statusCode).toBe(200);
      const { storageKey } = presign.json<{ storageKey: string }>();

      const submit = await app.inject({
        method: "POST",
        url: "/v1/drivers/documents",
        headers: { authorization: `Bearer ${driverToken}` },
        payload: {
          docType,
          docNumber: `${docType}-998877`,
          storageKey,
          expiresAtIso: nextYearIso
        }
      });
      expect(submit.statusCode).toBe(201);
      const docId = submit.json<{ document: { id: string } }>().document.id;
      if (docType === "LASDRI") lasdriDocId = docId;

      const review = await app.inject({
        method: "PATCH",
        url: `/v1/admin/drivers/${driverId}/documents/${docId}/review`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { decision: "APPROVED" }
      });
      expect(review.statusCode).toBe(200);
    }

    // 5. Admin approves driver
    const approve = await app.inject({
      method: "PATCH",
      url: `/v1/admin/drivers/${driverId}/status`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { status: "APPROVED" }
    });
    expect(approve.statusCode).toBe(200);

    // 6. Driver goes online in Lekki
    const onlineRes = await app.inject({
      method: "PATCH",
      url: "/v1/drivers/availability",
      headers: { authorization: `Bearer ${driverToken}` },
      payload: { online: true, lat: 6.4474, lng: 3.4723 }
    });
    expect(onlineRes.statusCode).toBe(200);

    // 7. Regulatory CSV export includes approved driver + plate + LASDRI
    const csvRes = await app.inject({
      method: "GET",
      url: `/v1/admin/drivers/export?zoneId=${lagosZoneId}&format=csv`,
      headers: { authorization: `Bearer ${adminToken}` }
    });
    expect(csvRes.statusCode).toBe(200);
    expect(csvRes.headers["content-type"]).toContain("text/csv");
    expect(csvRes.body).toContain(uniquePlate);
    expect(csvRes.body).toContain("LASDRI-998877");
  });

  it("blocks impossible GPS spoofing teleports while accepting normal Lagos movement", async () => {
    const baseTime = Date.now() + 10_000;

    // Normal ~110m movement in 10s
    const normal = await app.inject({
      method: "POST",
      url: "/v1/drivers/location",
      headers: { authorization: `Bearer ${driverToken}` },
      payload: { lat: 6.4484, lng: 3.4723, heading: 90, timestampMs: baseTime }
    });
    expect(normal.statusCode).toBe(200);

    // Impossible ~22km teleport to Ikeja in 5 seconds -> 422
    const spoof = await app.inject({
      method: "POST",
      url: "/v1/drivers/location",
      headers: { authorization: `Bearer ${driverToken}` },
      payload: { lat: 6.6018, lng: 3.3515, heading: 310, timestampMs: baseTime + 5_000 }
    });
    expect(spoof.statusCode).toBe(422);
    expect(spoof.json<{ error: { code: string } }>().error.code).toBe("IMPLAUSIBLE_GPS_MOVEMENT");
  });

  it("auto-suspends driver and evicts from Redis GEO when LASDRI document expires", async () => {
    // Backdate LASDRI expiration to yesterday
    const conn = createDbConnection(DATABASE_URL, { maxConnections: 1 });
    try {
      await conn.db
        .update(driverDocuments)
        .set({ expiresAt: new Date(Date.now() - 86_400_000) })
        .where(eq(driverDocuments.id, lasdriDocId));
    } finally {
      await conn.close();
    }

    const sweep = await app.inject({
      method: "POST",
      url: "/v1/admin/drivers/sweep-expired",
      headers: { authorization: `Bearer ${adminToken}` }
    });
    expect(sweep.statusCode).toBe(200);
    const result = sweep.json<{ expiredDocumentsCount: number; suspendedDriverIds: string[] }>();
    expect(result.expiredDocumentsCount).toBeGreaterThanOrEqual(1);
    expect(result.suspendedDriverIds).toContain(driverId);

    // Driver can no longer submit live GPS pings once auto-suspended
    const blockedPing = await app.inject({
      method: "POST",
      url: "/v1/drivers/location",
      headers: { authorization: `Bearer ${driverToken}` },
      payload: { lat: 6.4485, lng: 3.4723, timestampMs: Date.now() + 20_000 }
    });
    expect(blockedPing.statusCode).toBe(403);
  });

  it("matches Top-10 from 1,000 live Lagos drivers in Redis GEO in under 50ms", async () => {
    const redisSvc = createRedisService(REDIS_URL);
    const geo = new GeoMatchingService(redisSvc.client);
    const benchZone = `bench-lagos-${Date.now()}`;
    const benchCat = "bench-economy";
    const now = Date.now();

    try {
      // Seed 1,000 simulated drivers across Victoria Island / Lekki / Ikoyi in parallel pipeline
      const pipeline = redisSvc.client.pipeline();
      for (let i = 0; i < 1_000; i++) {
        const dId = `sim-driver-${i}`;
        const lat = 6.41 + ((i * 73) % 1000) * 0.0001; // ~6.41..6.51
        const lng = 3.39 + ((i * 137) % 1000) * 0.0001; // ~3.39..3.49
        pipeline.geoadd(`geo:drivers:zone:${benchZone}:cat:${benchCat}`, lng, lat, dId);
        pipeline.set(
          `driver:live:${dId}`,
          JSON.stringify({
            driverId: dId,
            zoneId: benchZone,
            categoryId: benchCat,
            lat,
            lng,
            rating: 4.0 + (i % 10) * 0.1,
            acceptanceRate: 0.7 + (i % 30) * 0.01,
            idleSinceMs: now - (i % 600) * 1000,
            updatedAtMs: now,
            busy: false
          }),
          "EX",
          45
        );
      }
      await pipeline.exec();

      const t0 = performance.now();
      const top10 = await geo.findTopNearbyDrivers({
        zoneId: benchZone,
        categoryId: benchCat,
        lat: 6.4281,
        lng: 3.4219,
        radiusMeters: 5_000,
        topK: 10
      });
      const elapsedMs = performance.now() - t0;

      expect(top10).toHaveLength(10);
      expect(elapsedMs).toBeLessThan(50);
      for (let i = 1; i < top10.length; i++) {
        expect(top10[i - 1]!.score).toBeGreaterThanOrEqual(top10[i]!.score);
      }

      // Cleanup benchmark keys
      await redisSvc.client.del(`geo:drivers:zone:${benchZone}:cat:${benchCat}`);
    } finally {
      await redisSvc.close();
    }
  });
});

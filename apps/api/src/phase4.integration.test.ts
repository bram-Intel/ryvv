import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDbConnection,
  driverProfiles,
  eq,
  runMigrations,
  seedDatabase,
  serviceZones
} from "@ryvv/db";
import { buildApp } from "./app.js";

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgresql://ryvv:ryvv_dev_password@localhost:5432/ryvv_dev";
const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";
const WEBHOOK_SECRET = "ryvv-phase4-test-paystack-secret";

function signPaystackPayload(payload: unknown): string {
  return crypto
    .createHmac("sha512", WEBHOOK_SECRET)
    .update(JSON.stringify(payload))
    .digest("hex");
}

describe("Phase 4 Live Integration (Double-Entry Ledger, Instant Wallet Escrow/Refund, Cash Commission Debt Cap & Paystack Webhooks)", () => {
  const app = buildApp({
    envOverrides: {
      NODE_ENV: "test",
      DATABASE_URL,
      REDIS_URL,
      OTP_DEV_BYPASS: true,
      PAYSTACK_WEBHOOK_SECRET: WEBHOOK_SECRET
    },
    connectInfra: true
  });

  let adminToken = "";
  let lagosZoneId = "";
  let economyCategoryId = "";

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
      payload: { channel: "EMAIL", email, code, intendedRole: role, fullName: email.split("@")[0] }
    });
    return verify.json<{ accessToken: string; user: { id: string } }>();
  }

  async function createApprovedOnlineDriver(tag: string) {
    const auth = await loginViaEmailOtp(`p4-drv-${tag}-${Date.now()}@ryvv.test`, "DRIVER");
    const plate = `APP-${Math.floor(10000 + Math.random() * 89999)}`;
    const onboard = await app.inject({
      method: "POST",
      url: "/v1/drivers/onboarding",
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload: {
        zoneSlug: "lagos",
        vehicleCategoryCode: "ECONOMY",
        vehicle: {
          make: "Honda",
          model: "Civic",
          year: 2022,
          color: "White",
          plateNumber: plate,
          engineCc: 1800
        }
      }
    });
    const driverId = onboard.json<{ driver: { id: string } }>().driver.id;

    const conn = createDbConnection(DATABASE_URL, { maxConnections: 1 });
    try {
      await conn.db
        .update(driverProfiles)
        .set({ status: "APPROVED", approvedAt: new Date() })
        .where(eq(driverProfiles.id, driverId));
    } finally {
      await conn.close();
    }

    await app.inject({
      method: "PATCH",
      url: "/v1/drivers/availability",
      headers: { authorization: `Bearer ${auth.accessToken}` },
      payload: { online: true, lat: 6.4474, lng: 3.4723 }
    });

    return { token: auth.accessToken, userId: auth.user.id, driverId };
  }

  beforeAll(async () => {
    await runMigrations(DATABASE_URL);
    await seedDatabase(DATABASE_URL);
    await app.ready();

    adminToken = (await loginViaEmailOtp("admin@ryvv.app")).accessToken;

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

    // Put Lagos in FIXED mode for deterministic acceptance steps
    await app.inject({
      method: "PATCH",
      url: `/v1/admin/zones/${lagosZoneId}/pricing-mode`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { pricingMode: "FIXED" }
    });
  });

  afterAll(async () => {
    if (lagosZoneId) {
      const conn = createDbConnection(DATABASE_URL, { maxConnections: 1 });
      try {
        await conn.db
          .update(serviceZones)
          .set({ pricingMode: "BIDDING", driverDebtCeilingKobo: 1_000_000 })
          .where(eq(serviceZones.id, lagosZoneId));
      } finally {
        await conn.close();
      }
    }
    await app.close();
  });

  it("verifies Paystack HMAC-SHA512 webhook idempotency, WALLET escrow hold, instant cancel refund, and completed split", async () => {
    const riderAuth = await loginViaEmailOtp(`p4-rider-${Date.now()}@ryvv.test`, "RIDER");
    const driver = await createApprovedOnlineDriver("wallet");

    // 1. Initialize ₦10,000 Rider Wallet top-up
    const topupRes = await app.inject({
      method: "POST",
      url: "/v1/finance/wallet/topup",
      headers: { authorization: `Bearer ${riderAuth.accessToken}` },
      payload: { idempotencyKey: crypto.randomUUID(), amountKobo: 1_000_000 }
    });
    expect(topupRes.statusCode).toBe(201);
    const { reference } = topupRes.json<{ transaction: { reference: string } }>().transaction;

    const webhookPayload = {
      event: "charge.success",
      data: { reference, amount: 1_000_000, currency: "NGN", status: "success" }
    };

    // Invalid signature -> 401
    const badSig = await app.inject({
      method: "POST",
      url: "/v1/webhooks/paystack",
      headers: { "x-paystack-signature": "forged-signature" },
      payload: webhookPayload
    });
    expect(badSig.statusCode).toBe(401);

    // Valid signature -> credits ₦10,000
    const sig = signPaystackPayload(webhookPayload);
    const goodHook = await app.inject({
      method: "POST",
      url: "/v1/webhooks/paystack",
      headers: { "x-paystack-signature": sig },
      payload: webhookPayload
    });
    expect(goodHook.statusCode).toBe(200);

    // Duplicate webhook retry -> idempotent, NO double-credit!
    const dupHook = await app.inject({
      method: "POST",
      url: "/v1/webhooks/paystack",
      headers: { "x-paystack-signature": sig },
      payload: webhookPayload
    });
    expect(dupHook.statusCode).toBe(200);
    expect(dupHook.json<{ idempotentReplay: boolean }>().idempotentReplay).toBe(true);

    const bal1 = await app.inject({
      method: "GET",
      url: "/v1/finance/me",
      headers: { authorization: `Bearer ${riderAuth.accessToken}` }
    });
    expect(bal1.json<{ walletBalanceKobo: number }>().walletBalanceKobo).toBe(1_000_000);

    // 2. Book WALLET trip -> Driver accepts (Escrow holds fare) -> Rider cancels (Instant 100% refund!)
    const trip1Res = await app.inject({
      method: "POST",
      url: "/v1/trips",
      headers: { authorization: `Bearer ${riderAuth.accessToken}` },
      payload: {
        idempotencyKey: crypto.randomUUID(),
        vehicleCategoryId: economyCategoryId,
        pickup: { lat: 6.4474, lng: 3.4723, address: "Lekki Phase 1" },
        dropoff: { lat: 6.4281, lng: 3.4219, address: "Victoria Island" },
        paymentMethod: "WALLET"
      }
    });
    const trip1Id = trip1Res.json<{ trip: { id: string } }>().trip.id;

    const acc1 = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip1Id}/accept`,
      headers: { authorization: `Bearer ${driver.token}` }
    });
    expect(acc1.statusCode).toBe(200);
    const heldFare = acc1.json<{ trip: { agreedFareKobo: number } }>().trip.agreedFareKobo;

    const balDuringEscrow = await app.inject({
      method: "GET",
      url: "/v1/finance/me",
      headers: { authorization: `Bearer ${riderAuth.accessToken}` }
    });
    expect(balDuringEscrow.json<{ walletBalanceKobo: number }>().walletBalanceKobo).toBe(
      1_000_000 - heldFare
    );

    // Cancel -> instant 1ms 100% refund back to ₦10,000!
    const cancel1 = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip1Id}/cancel`,
      headers: { authorization: `Bearer ${riderAuth.accessToken}` },
      payload: { reason: "Plans changed" }
    });
    expect(cancel1.statusCode).toBe(200);

    const balAfterRefund = await app.inject({
      method: "GET",
      url: "/v1/finance/me",
      headers: { authorization: `Bearer ${riderAuth.accessToken}` }
    });
    expect(balAfterRefund.json<{ walletBalanceKobo: number }>().walletBalanceKobo).toBe(1_000_000);

    // 3. Book second WALLET trip -> complete -> Driver Earnings credited exact driverNetKobo!
    const trip2Res = await app.inject({
      method: "POST",
      url: "/v1/trips",
      headers: { authorization: `Bearer ${riderAuth.accessToken}` },
      payload: {
        idempotencyKey: crypto.randomUUID(),
        vehicleCategoryId: economyCategoryId,
        pickup: { lat: 6.4474, lng: 3.4723, address: "Lekki Phase 1" },
        dropoff: { lat: 6.4281, lng: 3.4219, address: "Victoria Island" },
        paymentMethod: "WALLET"
      }
    });
    const trip2 = trip2Res.json<{ trip: { id: string; pickupPin: string } }>().trip;

    await app.inject({
      method: "POST",
      url: `/v1/trips/${trip2.id}/accept`,
      headers: { authorization: `Bearer ${driver.token}` }
    });
    await app.inject({
      method: "POST",
      url: `/v1/trips/${trip2.id}/arrive`,
      headers: { authorization: `Bearer ${driver.token}` }
    });
    await app.inject({
      method: "POST",
      url: `/v1/trips/${trip2.id}/start`,
      headers: { authorization: `Bearer ${driver.token}` },
      payload: { pickupPin: trip2.pickupPin }
    });
    const comp2 = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip2.id}/complete`,
      headers: { authorization: `Bearer ${driver.token}` }
    });
    expect(comp2.statusCode).toBe(200);
    const settledTrip = comp2.json<{ trip: { driverNetKobo: number; finalFareKobo: number } }>().trip;

    const drvFin = await app.inject({
      method: "GET",
      url: "/v1/finance/me",
      headers: { authorization: `Bearer ${driver.token}` }
    });
    expect(drvFin.json<{ driver: { earningsBalanceKobo: number } }>().driver.earningsBalanceKobo).toBe(
      settledTrip.driverNetKobo
    );
  });

  it("accrues CASH trip commission + Lagos ₦20 levy, blocks driver at debt ceiling, unlocks after Paystack settlement, and preserves global zero-sum ledger invariant", async () => {
    const riderAuth = await loginViaEmailOtp(`p4-cash-rider-${Date.now()}@ryvv.test`, "RIDER");
    const driver = await createApprovedOnlineDriver("cash");

    // Temporarily lower Lagos debt ceiling to ₦500 (50,000 kobo) to trigger lock after 1 cash trip
    const conn = createDbConnection(DATABASE_URL, { maxConnections: 1 });
    try {
      await conn.db
        .update(serviceZones)
        .set({ driverDebtCeilingKobo: 50_000 })
        .where(eq(serviceZones.id, lagosZoneId));
    } finally {
      await conn.close();
    }

    const tripRes = await app.inject({
      method: "POST",
      url: "/v1/trips",
      headers: { authorization: `Bearer ${riderAuth.accessToken}` },
      payload: {
        idempotencyKey: crypto.randomUUID(),
        vehicleCategoryId: economyCategoryId,
        pickup: { lat: 6.4474, lng: 3.4723, address: "Lekki Phase 1" },
        dropoff: { lat: 6.4281, lng: 3.4219, address: "Victoria Island" },
        paymentMethod: "CASH"
      }
    });
    const trip = tripRes.json<{ trip: { id: string; pickupPin: string } }>().trip;

    await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.id}/accept`,
      headers: { authorization: `Bearer ${driver.token}` }
    });
    await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.id}/arrive`,
      headers: { authorization: `Bearer ${driver.token}` }
    });
    await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.id}/start`,
      headers: { authorization: `Bearer ${driver.token}` },
      payload: { pickupPin: trip.pickupPin }
    });
    const comp = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.id}/complete`,
      headers: { authorization: `Bearer ${driver.token}` }
    });
    expect(comp.statusCode).toBe(200);
    const { platformCommissionKobo, stateLevyKobo } = comp.json<{
      trip: { platformCommissionKobo: number; stateLevyKobo: number };
    }>().trip;
    const expectedOwed = platformCommissionKobo + stateLevyKobo;
    expect(expectedOwed).toBeGreaterThan(50_000);

    // Driver checks finance -> owes commission + Lagos ₦20 levy & is flagged blocked
    const finBefore = await app.inject({
      method: "GET",
      url: "/v1/finance/me",
      headers: { authorization: `Bearer ${driver.token}` }
    });
    expect(finBefore.json<{ driver: { commissionOwedKobo: number; dispatchBlockedByDebt: boolean } }>().driver).toEqual(
      expect.objectContaining({
        commissionOwedKobo: expectedOwed,
        dispatchBlockedByDebt: true
      })
    );

    // Driver goes offline and tries to go back online -> 403 COMMISSION_DEBT_LIMIT_REACHED!
    await app.inject({
      method: "PATCH",
      url: "/v1/drivers/availability",
      headers: { authorization: `Bearer ${driver.token}` },
      payload: { online: false }
    });
    const blockedOnline = await app.inject({
      method: "PATCH",
      url: "/v1/drivers/availability",
      headers: { authorization: `Bearer ${driver.token}` },
      payload: { online: true, lat: 6.4474, lng: 3.4723 }
    });
    expect(blockedOnline.statusCode).toBe(403);
    expect(blockedOnline.json<{ error: { code: string } }>().error.code).toBe(
      "COMMISSION_DEBT_LIMIT_REACHED"
    );

    // Driver settles owed commission via 1-way Paystack checkout + webhook
    const settleInit = await app.inject({
      method: "POST",
      url: "/v1/finance/driver/commission/settle",
      headers: { authorization: `Bearer ${driver.token}` },
      payload: { idempotencyKey: crypto.randomUUID() }
    });
    expect(settleInit.statusCode).toBe(201);
    const { reference, amountKobo } = settleInit.json<{
      transaction: { reference: string; amountKobo: number };
    }>().transaction;
    expect(amountKobo).toBe(expectedOwed);

    const hookPayload = {
      event: "charge.success",
      data: { reference, amount: amountKobo, currency: "NGN", status: "success" }
    };
    const hookRes = await app.inject({
      method: "POST",
      url: "/v1/webhooks/paystack",
      headers: { "x-paystack-signature": signPaystackPayload(hookPayload) },
      payload: hookPayload
    });
    expect(hookRes.statusCode).toBe(200);

    // Driver is immediately unlocked to go back online!
    const unlockedOnline = await app.inject({
      method: "PATCH",
      url: "/v1/drivers/availability",
      headers: { authorization: `Bearer ${driver.token}` },
      payload: { online: true, lat: 6.4474, lng: 3.4723 }
    });
    expect(unlockedOnline.statusCode).toBe(200);

    // Admin Global Double-Entry Reconciliation: SUM(all accounts) === 0 ALWAYS!
    const summaryRes = await app.inject({
      method: "GET",
      url: "/v1/admin/finance/summary",
      headers: { authorization: `Bearer ${adminToken}` }
    });
    expect(summaryRes.statusCode).toBe(200);
    const summary = summaryRes.json<{
      invariantBalanced: boolean;
      globalNetSumKobo: number;
      platformRevenueKobo: number;
      stateLevyPayableKobo: number;
      tripEscrowHeldKobo: number;
    }>();
    expect(summary.invariantBalanced).toBe(true);
    expect(summary.globalNetSumKobo).toBe(0);
    expect(summary.tripEscrowHeldKobo).toBe(0);
    expect(summary.platformRevenueKobo).toBeGreaterThan(0);
    expect(summary.stateLevyPayableKobo).toBeGreaterThanOrEqual(4_000);
  });
});

import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  and,
  auditLogs,
  createDbConnection,
  desc,
  driverProfiles,
  eq,
  runMigrations,
  seedDatabase,
  serviceZones,
  trips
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

  it("supports admin-configurable standard/promo commissions with audit logs and zero retroactive impact on completed trips", async () => {
    const riderAuth = await loginViaEmailOtp(`p4-comm-rider-${Date.now()}@ryvv.test`, "RIDER");
    const driver = await createApprovedOnlineDriver("comm");

    // 1. Admin configures proposed 10% standard + 8% introductory promo -> verified in audit_logs
    const setPromoRes = await app.inject({
      method: "PATCH",
      url: `/v1/admin/zones/${lagosZoneId}/categories/${economyCategoryId}/commission`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        commissionBps: 1_000,
        promoCommissionBps: 800,
        promoLabel: "Introductory 8% Rate",
        promoEndsAtIso: new Date(Date.now() + 7 * 86_400_000).toISOString()
      }
    });
    expect(setPromoRes.statusCode).toBe(200);
    const updatedCat = setPromoRes.json<{
      category: { commissionBps: number; promoCommissionBps: number };
    }>().category;
    expect(updatedCat.commissionBps).toBe(1_000);
    expect(updatedCat.promoCommissionBps).toBe(800);

    // 2. Complete a CASH trip under the active 8% promo -> immutable snapshot recorded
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
    const createdTrip = tripRes.json<{ trip: { id: string; pickupPin: string } }>().trip;

    await app.inject({
      method: "POST",
      url: `/v1/trips/${createdTrip.id}/accept`,
      headers: { authorization: `Bearer ${driver.token}` }
    });
    await app.inject({
      method: "POST",
      url: `/v1/trips/${createdTrip.id}/arrive`,
      headers: { authorization: `Bearer ${driver.token}` }
    });
    await app.inject({
      method: "POST",
      url: `/v1/trips/${createdTrip.id}/start`,
      headers: { authorization: `Bearer ${driver.token}` },
      payload: { pickupPin: createdTrip.pickupPin }
    });
    const compRes = await app.inject({
      method: "POST",
      url: `/v1/trips/${createdTrip.id}/complete`,
      headers: { authorization: `Bearer ${driver.token}` }
    });
    expect(compRes.statusCode).toBe(200);
    const completedSnapshot = compRes.json<{
      trip: {
        appliedCommissionBps: number;
        appliedCommissionSource: string;
        platformCommissionKobo: number;
        driverNetKobo: number;
      };
    }>().trip;
    expect(completedSnapshot.appliedCommissionBps).toBe(800);
    expect(completedSnapshot.appliedCommissionSource).toBe("PROMO");

    // 3. Admin changes rate back to 15% (clearing promo) -> previously completed trip MUST NOT change!
    const restoreRes = await app.inject({
      method: "PATCH",
      url: `/v1/admin/zones/${lagosZoneId}/categories/${economyCategoryId}/commission`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        commissionBps: 1_500,
        promoCommissionBps: null,
        promoLabel: null,
        promoEndsAtIso: null
      }
    });
    expect(restoreRes.statusCode).toBe(200);

    const conn = createDbConnection(DATABASE_URL, { maxConnections: 1 });
    try {
      const [persistedTrip] = await conn.db
        .select()
        .from(trips)
        .where(eq(trips.id, createdTrip.id))
        .limit(1);
      expect(persistedTrip?.appliedCommissionBps).toBe(800);
      expect(persistedTrip?.platformCommissionKobo).toBe(completedSnapshot.platformCommissionKobo);
      expect(persistedTrip?.driverNetKobo).toBe(completedSnapshot.driverNetKobo);

      const [latestAudit] = await conn.db
        .select()
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.action, "CATEGORY_COMMISSION_UPDATED"),
            eq(auditLogs.resourceId, economyCategoryId)
          )
        )
        .orderBy(desc(auditLogs.createdAt))
        .limit(1);
      expect(latestAudit).toBeDefined();
      expect(latestAudit?.beforeState).toEqual(
        expect.objectContaining({ commissionBps: 1_000, promoCommissionBps: 800 })
      );
      expect(latestAudit?.afterState).toEqual(
        expect.objectContaining({ commissionBps: 1_500, promoCommissionBps: null })
      );
    } finally {
      await conn.close();
    }
  });

  it("settles direct Paystack CARD ride payment with transparent rider booking fee while keeping driver net untouched and ledger zero-sum", async () => {
    const riderAuth = await loginViaEmailOtp(`p4-direct-${Date.now()}@ryvv.test`, "RIDER");
    const driver = await createApprovedOnlineDriver("directpay");

    // Configure Lagos booking fee = ₦150 (15,000 kobo)
    const feeRes = await app.inject({
      method: "PATCH",
      url: `/v1/admin/zones/${lagosZoneId}/booking-fee`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { digitalBookingFeeKobo: 15_000 }
    });
    expect(feeRes.statusCode).toBe(200);

    const tripRes = await app.inject({
      method: "POST",
      url: "/v1/trips",
      headers: { authorization: `Bearer ${riderAuth.accessToken}` },
      payload: {
        idempotencyKey: crypto.randomUUID(),
        vehicleCategoryId: economyCategoryId,
        pickup: { lat: 6.4474, lng: 3.4723, address: "Lekki Phase 1" },
        dropoff: { lat: 6.4281, lng: 3.4219, address: "Victoria Island" },
        paymentMethod: "CARD"
      }
    });
    const trip = tripRes.json<{ trip: { id: string; pickupPin: string } }>().trip;

    const acceptRes = await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.id}/accept`,
      headers: { authorization: `Bearer ${driver.token}` }
    });
    expect(acceptRes.statusCode).toBe(200);
    const acceptedTrip = acceptRes.json<{
      trip: {
        agreedFareKobo: number;
        riderBookingFeeKobo: number;
        driverNetKobo: number;
        platformCommissionKobo: number;
        stateLevyKobo: number;
      };
    }>().trip;
    expect(acceptedTrip.riderBookingFeeKobo).toBe(15_000);
    expect(
      acceptedTrip.driverNetKobo +
        acceptedTrip.platformCommissionKobo +
        acceptedTrip.stateLevyKobo
    ).toBe(acceptedTrip.agreedFareKobo);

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
    await app.inject({
      method: "POST",
      url: `/v1/trips/${trip.id}/complete`,
      headers: { authorization: `Bearer ${driver.token}` }
    });

    // Rider initiates direct Paystack checkout -> fare + ₦150 booking fee
    const initRes = await app.inject({
      method: "POST",
      url: `/v1/finance/trips/${trip.id}/paystack/initialize`,
      headers: { authorization: `Bearer ${riderAuth.accessToken}` },
      payload: { idempotencyKey: crypto.randomUUID() }
    });
    expect(initRes.statusCode).toBe(201);
    const { transaction, breakdown } = initRes.json<{
      transaction: { reference: string; amountKobo: number };
      breakdown: { agreedFareKobo: number; riderBookingFeeKobo: number; totalPayableKobo: number };
    }>();
    expect(breakdown.riderBookingFeeKobo).toBe(15_000);
    expect(breakdown.totalPayableKobo).toBe(acceptedTrip.agreedFareKobo + 15_000);

    const hookPayload = {
      event: "charge.success",
      data: {
        reference: transaction.reference,
        amount: transaction.amountKobo,
        currency: "NGN",
        status: "success"
      }
    };
    const hookRes = await app.inject({
      method: "POST",
      url: "/v1/webhooks/paystack",
      headers: { "x-paystack-signature": signPaystackPayload(hookPayload) },
      payload: hookPayload
    });
    expect(hookRes.statusCode).toBe(200);

    const drvFin = await app.inject({
      method: "GET",
      url: "/v1/finance/me",
      headers: { authorization: `Bearer ${driver.token}` }
    });
    expect(drvFin.json<{ driver: { earningsBalanceKobo: number } }>().driver.earningsBalanceKobo).toBe(
      acceptedTrip.driverNetKobo
    );

    const summaryRes = await app.inject({
      method: "GET",
      url: "/v1/admin/finance/summary",
      headers: { authorization: `Bearer ${adminToken}` }
    });
    expect(summaryRes.json<{ invariantBalanced: boolean; globalNetSumKobo: number }>()).toEqual(
      expect.objectContaining({ invariantBalanced: true, globalNetSumKobo: 0 })
    );
  });
});

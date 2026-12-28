import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  driverProfiles,
  eq,
  paymentTransactions,
  serviceZones,
  trips,
  users,
  type RyvvDatabase
} from "@ryvv/db";
import { recordAuditLog } from "../audit/audit-service.js";
import type { createAuthGuards } from "../identity/auth-guard.js";
import {
  driverCommissionDueAccountCode,
  driverEarningsAccountCode,
  riderWalletAccountCode,
  type LedgerService
} from "./ledger-service.js";
import type { PaymentGateway } from "./payment-gateway.js";

const walletTopupSchema = z.object({
  idempotencyKey: z.string().uuid(),
  /** Minimum ₦500 (50,000 kobo), maximum ₦500,000 */
  amountKobo: z.number().int().min(50_000).max(50_000_000)
});

const settleCommissionSchema = z.object({
  idempotencyKey: z.string().uuid(),
  /** Optional partial or full settlement; defaults to full owed commission */
  amountKobo: z.number().int().min(10_000).max(50_000_000).optional()
});

const directTripPaymentSchema = z.object({
  idempotencyKey: z.string().uuid()
});

const paystackWebhookSchema = z.object({
  event: z.string(),
  data: z.object({
    reference: z.string().min(4),
    amount: z.number().int().positive(),
    currency: z.string().default("NGN"),
    status: z.string()
  })
});

export interface FinanceRoutesDeps {
  db: RyvvDatabase;
  ledgerService: LedgerService;
  paymentGateway: PaymentGateway;
  guards: ReturnType<typeof createAuthGuards>;
}

export function registerFinanceRoutes(app: FastifyInstance, deps: FinanceRoutesDeps): void {
  const { db, ledgerService, paymentGateway, guards } = deps;

  /** GET /v1/finance/me — Rider wallet & Driver earnings / cash commission liability summary */
  app.get("/v1/finance/me", { preHandler: [guards.requireAuth] }, async (request) => {
    const userId = request.authUser!.sub;
    const role = request.authUser!.role;

    const walletBalanceKobo = await ledgerService.getAccountBalanceKobo(
      riderWalletAccountCode(userId)
    );
    const statement = await ledgerService.getUserStatement(userId, 25);
    const userAccountIdSet = new Set(statement.accounts.map((a) => a.id));

    const formatEntryDescription = (entryType: string, reference: string | null): string => {
      switch (entryType) {
        case "CASH_COMMISSION_ACCRUAL":
          return "Platform commission on cash trip";
        case "CASH_STATE_LEVY_ACCRUAL":
          return "Lagos State ₦20 road levy";
        case "DRIVER_NET_PAYOUT":
        case "DIRECT_PAYSTACK_DRIVER_NET":
          return "Net driver payout from digital trip";
        case "DRIVER_COMMISSION_SETTLEMENT":
          return "Paystack commission settlement";
        case "RIDER_WALLET_TOPUP":
          return "Paystack wallet top-up";
        case "ESCROW_HOLD":
          return "Trip fare held in escrow";
        case "ESCROW_REFUND":
          return "Escrow refund on cancelled trip";
        default:
          return reference ? `Ref ${reference}` : "Account ledger entry";
      }
    };

    const formattedEntries = statement.entries.map((entry) => {
      const meta = (entry.metadata ?? {}) as { leg?: string; type?: string; reason?: string };
      const rawType = meta.leg ?? meta.type ?? "LEDGER_ENTRY";
      const isCreditToUser = userAccountIdSet.has(entry.creditAccountId);
      const isDebitFromUser = userAccountIdSet.has(entry.debitAccountId);
      const rawAmount = Number(entry.amountKobo ?? 0);
      const signedAmountKobo =
        isCreditToUser && !isDebitFromUser
          ? Math.abs(rawAmount)
          : isDebitFromUser && !isCreditToUser
            ? -Math.abs(rawAmount)
            : rawAmount;

      return {
        id: entry.id,
        amountKobo: signedAmountKobo,
        entryType: String(rawType),
        description: meta.reason ?? formatEntryDescription(String(rawType), entry.reference),
        reference: entry.reference,
        tripId: entry.tripId,
        createdAt: entry.createdAt instanceof Date ? entry.createdAt.toISOString() : String(entry.createdAt)
      };
    });

    if (role === "DRIVER") {
      const earningsBalanceKobo = await ledgerService.getAccountBalanceKobo(
        driverEarningsAccountCode(userId)
      );
      const rawCommissionBal = await ledgerService.getAccountBalanceKobo(
        driverCommissionDueAccountCode(userId)
      );
      const commissionOwedKobo = Math.max(0, -rawCommissionBal);

      const [driver] = await db
        .select({ zoneId: driverProfiles.zoneId })
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, userId))
        .limit(1);

      let debtCeilingKobo = 1_000_000;
      if (driver) {
        const [zone] = await db
          .select({ driverDebtCeilingKobo: serviceZones.driverDebtCeilingKobo })
          .from(serviceZones)
          .where(eq(serviceZones.id, driver.zoneId))
          .limit(1);
        debtCeilingKobo = zone?.driverDebtCeilingKobo ?? 1_000_000;
      }

      return {
        walletBalanceKobo,
        driver: {
          earningsBalanceKobo,
          commissionOwedKobo,
          debtCeilingKobo,
          dispatchBlockedByDebt: commissionOwedKobo >= debtCeilingKobo
        },
        recentEntries: formattedEntries
      };
    }

    return {
      walletBalanceKobo,
      recentEntries: formattedEntries
    };
  });

  /** POST /v1/finance/wallet/topup — 1-way Paystack top-up for instant-refund Rider Wallet */
  app.post(
    "/v1/finance/wallet/topup",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const parsed = walletTopupSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
        });
      }

      const userId = request.authUser!.sub;
      const [existing] = await db
        .select()
        .from(paymentTransactions)
        .where(eq(paymentTransactions.idempotencyKey, parsed.data.idempotencyKey))
        .limit(1);

      if (existing) {
        return reply.code(200).send({ transaction: existing, idempotentReplay: true });
      }

      const [user] = await db
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      const reference = `RYVV-TOPUP-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
      const checkout = await paymentGateway.initializeCheckout({
        reference,
        email: user?.email ?? `rider-${userId.slice(0, 8)}@ryvv.app`,
        amountKobo: parsed.data.amountKobo,
        metadata: { userId, purpose: "RIDER_WALLET_TOPUP" }
      });

      const [tx] = await db
        .insert(paymentTransactions)
        .values({
          reference,
          idempotencyKey: parsed.data.idempotencyKey,
          userId,
          provider: checkout.provider,
          purpose: "RIDER_WALLET_TOPUP",
          amountKobo: parsed.data.amountKobo,
          currency: "NGN",
          status: "PENDING",
          authorizationUrl: checkout.authorizationUrl
        })
        .returning();

      return reply.code(201).send({ transaction: tx, idempotentReplay: false });
    }
  );

  /** POST /v1/finance/driver/commission/settle — 1-way Paystack settlement to clear cash-trip debt */
  app.post(
    "/v1/finance/driver/commission/settle",
    { preHandler: [guards.requireRoles("DRIVER", "ADMIN")] },
    async (request, reply) => {
      const parsed = settleCommissionSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
        });
      }

      const userId = request.authUser!.sub;
      const [existing] = await db
        .select()
        .from(paymentTransactions)
        .where(eq(paymentTransactions.idempotencyKey, parsed.data.idempotencyKey))
        .limit(1);

      if (existing) {
        return reply.code(200).send({ transaction: existing, idempotentReplay: true });
      }

      const rawDueBalance = await ledgerService.getAccountBalanceKobo(
        driverCommissionDueAccountCode(userId)
      );
      const owedKobo = Math.max(0, -rawDueBalance);
      const settleAmountKobo = parsed.data.amountKobo ?? owedKobo;

      if (settleAmountKobo <= 0) {
        return reply.code(400).send({
          error: { code: "NO_COMMISSION_OWED", message: "No outstanding commission balance to settle." }
        });
      }

      const [user] = await db
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      const reference = `RYVV-COMM-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
      const checkout = await paymentGateway.initializeCheckout({
        reference,
        email: user?.email ?? `driver-${userId.slice(0, 8)}@ryvv.app`,
        amountKobo: settleAmountKobo,
        metadata: { userId, purpose: "DRIVER_COMMISSION_SETTLEMENT" }
      });

      const [tx] = await db
        .insert(paymentTransactions)
        .values({
          reference,
          idempotencyKey: parsed.data.idempotencyKey,
          userId,
          provider: checkout.provider,
          purpose: "DRIVER_COMMISSION_SETTLEMENT",
          amountKobo: settleAmountKobo,
          currency: "NGN",
          status: "PENDING",
          authorizationUrl: checkout.authorizationUrl
        })
        .returning();

      return reply.code(201).send({ transaction: tx, idempotentReplay: false });
    }
  );

  /**
   * POST /v1/finance/trips/:tripId/paystack/initialize
   * Direct Paystack ride checkout (MVP non-cash payment; no stored-value wallet required).
   * Charges agreedFareKobo + transparent riderBookingFeeKobo (never deducted from driver net).
   */
  app.post(
    "/v1/finance/trips/:tripId/paystack/initialize",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      const parsed = directTripPaymentSchema.safeParse(request.body);
      if (!params.success || !parsed.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid trip payment request." }
        });
      }

      const userId = request.authUser!.sub;
      const [existing] = await db
        .select()
        .from(paymentTransactions)
        .where(eq(paymentTransactions.idempotencyKey, parsed.data.idempotencyKey))
        .limit(1);
      if (existing) {
        return reply.code(200).send({ transaction: existing, idempotentReplay: true });
      }

      const [trip] = await db
        .select()
        .from(trips)
        .where(eq(trips.id, params.data.tripId))
        .limit(1);

      if (!trip || trip.riderId !== userId) {
        return reply.code(404).send({
          error: { code: "TRIP_NOT_FOUND", message: "Trip not found." }
        });
      }

      if (trip.paymentMethod !== "CARD" && trip.paymentMethod !== "BANK_TRANSFER") {
        return reply.code(400).send({
          error: {
            code: "NOT_DIGITAL_PAYMENT_TRIP",
            message: "Direct Paystack checkout is only available for digital payment trips."
          }
        });
      }

      const agreedFareKobo = trip.agreedFareKobo ?? trip.finalFareKobo ?? trip.proposedFareKobo;
      const riderBookingFeeKobo = trip.riderBookingFeeKobo ?? 0;
      const totalPayableKobo = agreedFareKobo + riderBookingFeeKobo;

      const [user] = await db
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      const reference = `RYVV-TRIP-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
      const checkout = await paymentGateway.initializeCheckout({
        reference,
        email: user?.email ?? `rider-${userId.slice(0, 8)}@ryvv.app`,
        amountKobo: totalPayableKobo,
        metadata: {
          userId,
          tripId: trip.id,
          purpose: "TRIP_PAYMENT",
          agreedFareKobo,
          riderBookingFeeKobo
        }
      });

      const [tx] = await db
        .insert(paymentTransactions)
        .values({
          reference,
          idempotencyKey: parsed.data.idempotencyKey,
          userId,
          tripId: trip.id,
          provider: checkout.provider,
          purpose: "TRIP_PAYMENT",
          amountKobo: totalPayableKobo,
          currency: "NGN",
          status: "PENDING",
          authorizationUrl: checkout.authorizationUrl
        })
        .returning();

      return reply.code(201).send({
        transaction: tx,
        breakdown: {
          agreedFareKobo,
          riderBookingFeeKobo,
          totalPayableKobo
        },
        idempotentReplay: false
      });
    }
  );

  /**
   * POST /v1/webhooks/paystack
   * Constant-time HMAC-SHA512 verified, idempotent webhook settlement into double-entry ledger.
   */
  app.post("/v1/webhooks/paystack", async (request, reply) => {
    const rawBody =
      typeof request.body === "string" ? request.body : JSON.stringify(request.body ?? {});
    const signature = request.headers["x-paystack-signature"] as string | undefined;

    if (!paymentGateway.verifyWebhookSignature(rawBody, signature)) {
      return reply.code(401).send({
        error: { code: "INVALID_WEBHOOK_SIGNATURE", message: "Paystack signature verification failed." }
      });
    }

    const parsed = paystackWebhookSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: "INVALID_WEBHOOK_PAYLOAD", details: parsed.error.flatten() }
      });
    }

    if (parsed.data.event !== "charge.success" || parsed.data.data.status !== "success") {
      return reply.code(200).send({ received: true, ignored: true });
    }

    const { reference, amount } = parsed.data.data;
    const [tx] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.reference, reference))
      .limit(1);

    if (!tx) {
      return reply.code(404).send({
        error: { code: "PAYMENT_TX_NOT_FOUND", message: "Payment reference not recognized." }
      });
    }

    if (tx.status === "SUCCEEDED") {
      return reply.code(200).send({ received: true, idempotentReplay: true });
    }

    if (Number(tx.amountKobo) !== amount) {
      return reply.code(400).send({
        error: { code: "AMOUNT_MISMATCH", message: "Webhook amount does not match initialized checkout." }
      });
    }

    if (tx.purpose === "RIDER_WALLET_TOPUP") {
      await ledgerService.creditRiderWalletFromPaystack({
        userId: tx.userId,
        amountKobo: amount,
        reference
      });
    } else if (tx.purpose === "TRIP_PAYMENT") {
      if (!tx.tripId) {
        return reply.code(400).send({
          error: { code: "TRIP_LINK_MISSING", message: "Direct trip payment missing tripId." }
        });
      }
      const [trip] = await db.select().from(trips).where(eq(trips.id, tx.tripId)).limit(1);
      if (!trip || !trip.driverId) {
        return reply.code(404).send({
          error: { code: "TRIP_NOT_FOUND", message: "Trip or assigned driver not found." }
        });
      }
      const [driver] = await db
        .select({ userId: driverProfiles.userId })
        .from(driverProfiles)
        .where(eq(driverProfiles.id, trip.driverId))
        .limit(1);
      if (!driver) {
        return reply.code(404).send({
          error: { code: "DRIVER_NOT_FOUND", message: "Assigned driver user not found." }
        });
      }
      await ledgerService.settleDirectTripFromPaystack({
        tripId: trip.id,
        driverUserId: driver.userId,
        driverNetKobo: trip.driverNetKobo ?? 0,
        platformCommissionKobo: trip.platformCommissionKobo ?? 0,
        riderBookingFeeKobo: trip.riderBookingFeeKobo ?? 0,
        stateLevyKobo: trip.stateLevyKobo ?? 0,
        reference
      });
    } else {
      await ledgerService.settleDriverCommissionFromPaystack({
        driverUserId: tx.userId,
        amountKobo: amount,
        reference
      });
    }

    const now = new Date();
    await db
      .update(paymentTransactions)
      .set({
        status: "SUCCEEDED",
        providerPayload: parsed.data,
        settledAt: now,
        updatedAt: now
      })
      .where(eq(paymentTransactions.id, tx.id));

    await recordAuditLog(db, {
      actorUserId: tx.userId,
      action: `PAYMENT_${tx.purpose}_SETTLED`,
      resourceType: "payment_transaction",
      resourceId: tx.id,
      afterState: { reference, amountKobo: amount, provider: "PAYSTACK" }
    });

    return reply.code(200).send({ received: true, settled: true, reference });
  });

  /** GET /v1/admin/finance/summary — Live financial reconciliation & zero-sum invariant proof */
  app.get(
    "/v1/admin/finance/summary",
    { preHandler: [guards.requireRoles("ADMIN", "FINANCE")] },
    async () => {
      return ledgerService.getFinanceReconciliationSummary();
    }
  );
}

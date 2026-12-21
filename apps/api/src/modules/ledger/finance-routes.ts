import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  driverProfiles,
  eq,
  paymentTransactions,
  serviceZones,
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
        recentEntries: statement.entries
      };
    }

    return {
      walletBalanceKobo,
      recentEntries: statement.entries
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

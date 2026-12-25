import crypto from "node:crypto";
import {
  desc,
  eq,
  inArray,
  ledgerAccounts,
  ledgerEntries,
  or,
  sql,
  type RyvvDatabase
} from "@ryvv/db";

export class LedgerDomainError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "LedgerDomainError";
  }
}

export interface DoubleEntryLeg {
  idempotencyKey: string;
  debitAccountCode: string;
  creditAccountCode: string;
  amountKobo: number;
  tripId?: string | null;
  reference: string;
  metadata?: Record<string, unknown>;
}

export const SYSTEM_ACCOUNT_CODES = {
  PLATFORM_REVENUE: "SYS_PLATFORM_REVENUE_NGN",
  LAGOS_LEVY_PAYABLE: "SYS_LAGOS_LEVY_PAYABLE_NGN",
  PAYSTACK_CLEARING: "SYS_PAYSTACK_CLEARING_NGN",
  CASH_CLEARING: "SYS_CASH_CLEARING_NGN",
  TRIP_ESCROW: "SYS_TRIP_ESCROW_NGN"
} as const;

export function riderWalletAccountCode(userId: string): string {
  return `USR_WALLET_${userId}`;
}

export function driverEarningsAccountCode(userId: string): string {
  return `DRV_EARNINGS_${userId}`;
}

export function driverCommissionDueAccountCode(userId: string): string {
  return `DRV_COMMISSION_DUE_${userId}`;
}

/**
 * Bank-grade Double-Entry Ledger Engine (Integer Kobo, Zero-Sum Conservation Invariant).
 *
 * Sign convention:
 * - Debit decreases account balance (-amountKobo)
 * - Credit increases account balance (+amountKobo)
 * - Across all ledger_accounts, SUM(balance_kobo) === 0 ALWAYS.
 * - Uses deterministic lexicographical `FOR UPDATE` row locking to prevent Postgres deadlocks.
 */
export class LedgerService {
  constructor(private readonly db: RyvvDatabase) {}

  async ensureAccount(params: {
    code: string;
    accountType:
      | "USER_WALLET"
      | "DRIVER_EARNINGS"
      | "DRIVER_COMMISSION_DUE"
      | "PLATFORM_REVENUE"
      | "STATE_LEVY_PAYABLE"
      | "PAYSTACK_CLEARING"
      | "CASH_CLEARING"
      | "TRIP_ESCROW";
    ownerUserId?: string | null;
    currency?: string;
  }) {
    await this.db
      .insert(ledgerAccounts)
      .values({
        code: params.code,
        accountType: params.accountType,
        ownerUserId: params.ownerUserId ?? null,
        currency: params.currency ?? "NGN",
        balanceKobo: 0
      })
      .onConflictDoNothing({ target: ledgerAccounts.code });

    const [account] = await this.db
      .select()
      .from(ledgerAccounts)
      .where(eq(ledgerAccounts.code, params.code))
      .limit(1);

    return account!;
  }

  async ensureSystemAccounts(): Promise<void> {
    await Promise.all([
      this.ensureAccount({
        code: SYSTEM_ACCOUNT_CODES.PLATFORM_REVENUE,
        accountType: "PLATFORM_REVENUE"
      }),
      this.ensureAccount({
        code: SYSTEM_ACCOUNT_CODES.LAGOS_LEVY_PAYABLE,
        accountType: "STATE_LEVY_PAYABLE"
      }),
      this.ensureAccount({
        code: SYSTEM_ACCOUNT_CODES.PAYSTACK_CLEARING,
        accountType: "PAYSTACK_CLEARING"
      }),
      this.ensureAccount({
        code: SYSTEM_ACCOUNT_CODES.CASH_CLEARING,
        accountType: "CASH_CLEARING"
      }),
      this.ensureAccount({
        code: SYSTEM_ACCOUNT_CODES.TRIP_ESCROW,
        accountType: "TRIP_ESCROW"
      })
    ]);
  }

  async getAccountBalanceKobo(code: string): Promise<number> {
    const [acc] = await this.db
      .select({ balanceKobo: ledgerAccounts.balanceKobo })
      .from(ledgerAccounts)
      .where(eq(ledgerAccounts.code, code))
      .limit(1);
    return Number(acc?.balanceKobo ?? 0);
  }

  /**
   * Atomically posts one or more double-entry legs inside a single database transaction.
   * - Idempotent per leg `idempotencyKey` (safe against webhook retries)
   * - Deterministic lock order by account code eliminates deadlocks
   * - Optional `nonNegativeDebitCodes` enforces sufficient wallet funds atomically under lock
   */
  async postJournal(
    legs: DoubleEntryLeg[],
    options?: { nonNegativeDebitCodes?: ReadonlySet<string> }
  ): Promise<{ transactionGroupId: string; entriesPosted: number; idempotentSkip: boolean }> {
    const validLegs = legs.filter((l) => l.amountKobo > 0);
    if (validLegs.length === 0) {
      return { transactionGroupId: crypto.randomUUID(), entriesPosted: 0, idempotentSkip: true };
    }

    for (const leg of validLegs) {
      if (!Number.isInteger(leg.amountKobo) || leg.amountKobo <= 0) {
        throw new LedgerDomainError(
          400,
          "INVALID_LEDGER_AMOUNT",
          "Ledger amount must be a positive integer in kobo."
        );
      }
      if (leg.debitAccountCode === leg.creditAccountCode) {
        throw new LedgerDomainError(
          400,
          "IDENTICAL_LEDGER_ACCOUNTS",
          "Debit and credit accounts must be distinct."
        );
      }
    }

    const transactionGroupId = crypto.randomUUID();
    const sortedCodes = Array.from(
      new Set(validLegs.flatMap((l) => [l.debitAccountCode, l.creditAccountCode]))
    ).sort((a, b) => a.localeCompare(b));

    return this.db.transaction(async (tx) => {
      // 1. Check idempotency keys first
      const keys = validLegs.map((l) => l.idempotencyKey);
      const existing = await tx
        .select({ idempotencyKey: ledgerEntries.idempotencyKey })
        .from(ledgerEntries)
        .where(inArray(ledgerEntries.idempotencyKey, keys));
      const existingSet = new Set(existing.map((e) => e.idempotencyKey));
      const pendingLegs = validLegs.filter((l) => !existingSet.has(l.idempotencyKey));

      if (pendingLegs.length === 0) {
        return { transactionGroupId, entriesPosted: 0, idempotentSkip: true };
      }

      // 2. Acquire deterministic row locks (ordered by code to prevent deadlocks)
      const lockedAccounts = new Map<string, { id: string; balanceKobo: number; version: number }>();
      for (const code of sortedCodes) {
        const rows = await tx.execute(
          sql`SELECT id, balance_kobo, version FROM ledger_accounts WHERE code = ${code} FOR UPDATE`
        );
        const row = rows[0] as
          | { id: string; balance_kobo: string | number; version: number }
          | undefined;
        if (!row) {
          throw new LedgerDomainError(
            500,
            "LEDGER_ACCOUNT_MISSING",
            `Ledger account '${code}' does not exist.`
          );
        }
        lockedAccounts.set(code, {
          id: row.id,
          balanceKobo: Number(row.balance_kobo),
          version: Number(row.version)
        });
      }

      // 3. Apply legs in memory first to validate non-negative wallet invariants
      for (const leg of pendingLegs) {
        const debitAcc = lockedAccounts.get(leg.debitAccountCode)!;
        const creditAcc = lockedAccounts.get(leg.creditAccountCode)!;

        debitAcc.balanceKobo -= leg.amountKobo;
        creditAcc.balanceKobo += leg.amountKobo;

        if (
          options?.nonNegativeDebitCodes?.has(leg.debitAccountCode) &&
          debitAcc.balanceKobo < 0
        ) {
          throw new LedgerDomainError(
            402,
            "INSUFFICIENT_WALLET_BALANCE",
            "Insufficient RYVV Wallet balance. Please top up or switch to Cash."
          );
        }
      }

      // 4. Persist immutable ledger entries & updated account balances
      const now = new Date();
      await tx.insert(ledgerEntries).values(
        pendingLegs.map((leg) => ({
          transactionGroupId,
          idempotencyKey: leg.idempotencyKey,
          debitAccountId: lockedAccounts.get(leg.debitAccountCode)!.id,
          creditAccountId: lockedAccounts.get(leg.creditAccountCode)!.id,
          amountKobo: leg.amountKobo,
          tripId: leg.tripId ?? null,
          reference: leg.reference,
          metadata: leg.metadata ?? null
        }))
      );

      for (const acc of lockedAccounts.values()) {
        await tx
          .update(ledgerAccounts)
          .set({
            balanceKobo: acc.balanceKobo,
            version: acc.version + 1,
            updatedAt: now
          })
          .where(eq(ledgerAccounts.id, acc.id));
      }

      return { transactionGroupId, entriesPosted: pendingLegs.length, idempotentSkip: false };
    });
  }

  /** Credits Rider's RYVV Wallet after Paystack confirms top-up */
  async creditRiderWalletFromPaystack(params: {
    userId: string;
    amountKobo: number;
    reference: string;
  }) {
    await this.ensureSystemAccounts();
    const walletCode = riderWalletAccountCode(params.userId);
    await this.ensureAccount({
      code: walletCode,
      accountType: "USER_WALLET",
      ownerUserId: params.userId
    });

    return this.postJournal([
      {
        idempotencyKey: `paystack:topup:${params.reference}`,
        debitAccountCode: SYSTEM_ACCOUNT_CODES.PAYSTACK_CLEARING,
        creditAccountCode: walletCode,
        amountKobo: params.amountKobo,
        reference: params.reference,
        metadata: { type: "RIDER_WALLET_TOPUP" }
      }
    ]);
  }

  /** Credits Driver's Commission-Due account after Paystack settles owed cash-trip commission */
  async settleDriverCommissionFromPaystack(params: {
    driverUserId: string;
    amountKobo: number;
    reference: string;
  }) {
    await this.ensureSystemAccounts();
    const dueCode = driverCommissionDueAccountCode(params.driverUserId);
    await this.ensureAccount({
      code: dueCode,
      accountType: "DRIVER_COMMISSION_DUE",
      ownerUserId: params.driverUserId
    });

    return this.postJournal([
      {
        idempotencyKey: `paystack:commission:${params.reference}`,
        debitAccountCode: SYSTEM_ACCOUNT_CODES.PAYSTACK_CLEARING,
        creditAccountCode: dueCode,
        amountKobo: params.amountKobo,
        reference: params.reference,
        metadata: { type: "DRIVER_COMMISSION_SETTLEMENT" }
      }
    ]);
  }

  /**
   * Direct Paystack ride payment (no stored-value wallet / no pre-auth hold).
   * Invariant: driverNet + (platformCommission + riderBookingFee) + stateLevy === totalPaid.
   * The rider digital booking fee protects RYVV's commission margin and is NEVER deducted from driver net.
   */
  async settleDirectTripFromPaystack(params: {
    tripId: string;
    driverUserId: string;
    driverNetKobo: number;
    platformCommissionKobo: number;
    riderBookingFeeKobo: number;
    stateLevyKobo: number;
    reference: string;
  }) {
    await this.ensureSystemAccounts();
    const earningsCode = driverEarningsAccountCode(params.driverUserId);
    await this.ensureAccount({
      code: earningsCode,
      accountType: "DRIVER_EARNINGS",
      ownerUserId: params.driverUserId
    });

    const legs: DoubleEntryLeg[] = [];
    if (params.driverNetKobo > 0) {
      legs.push({
        idempotencyKey: `paystack:trip:driver:${params.reference}`,
        debitAccountCode: SYSTEM_ACCOUNT_CODES.PAYSTACK_CLEARING,
        creditAccountCode: earningsCode,
        amountKobo: params.driverNetKobo,
        tripId: params.tripId,
        reference: params.reference,
        metadata: { type: "DIRECT_TRIP_PAYMENT", leg: "DRIVER_NET_PAYOUT" }
      });
    }
    const ryvvTotalKobo = params.platformCommissionKobo + params.riderBookingFeeKobo;
    if (ryvvTotalKobo > 0) {
      legs.push({
        idempotencyKey: `paystack:trip:commission:${params.reference}`,
        debitAccountCode: SYSTEM_ACCOUNT_CODES.PAYSTACK_CLEARING,
        creditAccountCode: SYSTEM_ACCOUNT_CODES.PLATFORM_REVENUE,
        amountKobo: ryvvTotalKobo,
        tripId: params.tripId,
        reference: params.reference,
        metadata: {
          type: "DIRECT_TRIP_PAYMENT",
          leg: "PLATFORM_COMMISSION_AND_BOOKING_FEE",
          platformCommissionKobo: params.platformCommissionKobo,
          riderBookingFeeKobo: params.riderBookingFeeKobo
        }
      });
    }
    if (params.stateLevyKobo > 0) {
      legs.push({
        idempotencyKey: `paystack:trip:levy:${params.reference}`,
        debitAccountCode: SYSTEM_ACCOUNT_CODES.PAYSTACK_CLEARING,
        creditAccountCode: SYSTEM_ACCOUNT_CODES.LAGOS_LEVY_PAYABLE,
        amountKobo: params.stateLevyKobo,
        tripId: params.tripId,
        reference: params.reference,
        metadata: { type: "DIRECT_TRIP_PAYMENT", leg: "STATE_LEVY" }
      });
    }

    return this.postJournal(legs);
  }

  /** Moves agreed fare from Rider Wallet -> Internal Trip Escrow on ride acceptance (0 bank hold!) */
  async holdRiderWalletInEscrow(params: {
    tripId: string;
    riderId: string;
    amountKobo: number;
    attemptSuffix?: string;
  }) {
    await this.ensureSystemAccounts();
    const walletCode = riderWalletAccountCode(params.riderId);
    await this.ensureAccount({
      code: walletCode,
      accountType: "USER_WALLET",
      ownerUserId: params.riderId
    });

    const suffix = params.attemptSuffix ? `:${params.attemptSuffix}` : "";
    return this.postJournal(
      [
        {
          idempotencyKey: `trip:escrow:hold:${params.tripId}${suffix}`,
          debitAccountCode: walletCode,
          creditAccountCode: SYSTEM_ACCOUNT_CODES.TRIP_ESCROW,
          amountKobo: params.amountKobo,
          tripId: params.tripId,
          reference: `ESCROW-HOLD-${params.tripId.slice(0, 8)}`,
          metadata: { type: "WALLET_ESCROW_HOLD" }
        }
      ],
      { nonNegativeDebitCodes: new Set([walletCode]) }
    );
  }

  /** Instant 1ms refund from Trip Escrow -> Rider Wallet on cancel or driver auto-redispatch */
  async refundEscrowToRiderWallet(params: {
    tripId: string;
    riderId: string;
    amountKobo: number;
    reason: string;
    attemptSuffix?: string;
  }) {
    await this.ensureSystemAccounts();
    const walletCode = riderWalletAccountCode(params.riderId);
    await this.ensureAccount({
      code: walletCode,
      accountType: "USER_WALLET",
      ownerUserId: params.riderId
    });

    const suffix = params.attemptSuffix ? `:${params.attemptSuffix}` : "";
    return this.postJournal([
      {
        idempotencyKey: `trip:escrow:refund:${params.tripId}${suffix}`,
        debitAccountCode: SYSTEM_ACCOUNT_CODES.TRIP_ESCROW,
        creditAccountCode: walletCode,
        amountKobo: params.amountKobo,
        tripId: params.tripId,
        reference: `ESCROW-REFUND-${params.tripId.slice(0, 8)}`,
        metadata: { type: "WALLET_ESCROW_REFUND", reason: params.reason }
      }
    ]);
  }

  /**
   * Settles a completed trip into the double-entry ledger:
   * - WALLET trip: splits Trip Escrow -> Driver Earnings + Platform Revenue + State Levy
   * - CASH trip: driver kept cash directly -> accrues Platform Commission + State Levy on Driver Commission Due
   */
  async settleCompletedTrip(params: {
    tripId: string;
    driverUserId: string;
    paymentMethod: "CASH" | "CARD" | "BANK_TRANSFER" | "WALLET";
    driverNetKobo: number;
    platformCommissionKobo: number;
    stateLevyKobo: number;
  }) {
    await this.ensureSystemAccounts();
    const earningsCode = driverEarningsAccountCode(params.driverUserId);
    const commissionDueCode = driverCommissionDueAccountCode(params.driverUserId);

    await Promise.all([
      this.ensureAccount({
        code: earningsCode,
        accountType: "DRIVER_EARNINGS",
        ownerUserId: params.driverUserId
      }),
      this.ensureAccount({
        code: commissionDueCode,
        accountType: "DRIVER_COMMISSION_DUE",
        ownerUserId: params.driverUserId
      })
    ]);

    const legs: DoubleEntryLeg[] = [];
    const ref = `TRIP-SETTLE-${params.tripId.slice(0, 8)}`;

    if (params.paymentMethod === "WALLET") {
      if (params.driverNetKobo > 0) {
        legs.push({
          idempotencyKey: `trip:settle:wallet:driver:${params.tripId}`,
          debitAccountCode: SYSTEM_ACCOUNT_CODES.TRIP_ESCROW,
          creditAccountCode: earningsCode,
          amountKobo: params.driverNetKobo,
          tripId: params.tripId,
          reference: ref,
          metadata: { leg: "DRIVER_NET_PAYOUT" }
        });
      }
      if (params.platformCommissionKobo > 0) {
        legs.push({
          idempotencyKey: `trip:settle:wallet:commission:${params.tripId}`,
          debitAccountCode: SYSTEM_ACCOUNT_CODES.TRIP_ESCROW,
          creditAccountCode: SYSTEM_ACCOUNT_CODES.PLATFORM_REVENUE,
          amountKobo: params.platformCommissionKobo,
          tripId: params.tripId,
          reference: ref,
          metadata: { leg: "PLATFORM_COMMISSION" }
        });
      }
      if (params.stateLevyKobo > 0) {
        legs.push({
          idempotencyKey: `trip:settle:wallet:levy:${params.tripId}`,
          debitAccountCode: SYSTEM_ACCOUNT_CODES.TRIP_ESCROW,
          creditAccountCode: SYSTEM_ACCOUNT_CODES.LAGOS_LEVY_PAYABLE,
          amountKobo: params.stateLevyKobo,
          tripId: params.tripId,
          reference: ref,
          metadata: { leg: "STATE_LEVY" }
        });
      }
    } else {
      // CASH (or direct driver transfer): driver collected cash -> owes RYVV commission + state levy
      if (params.platformCommissionKobo > 0) {
        legs.push({
          idempotencyKey: `trip:settle:cash:commission:${params.tripId}`,
          debitAccountCode: commissionDueCode,
          creditAccountCode: SYSTEM_ACCOUNT_CODES.PLATFORM_REVENUE,
          amountKobo: params.platformCommissionKobo,
          tripId: params.tripId,
          reference: ref,
          metadata: { leg: "CASH_COMMISSION_ACCRUAL" }
        });
      }
      if (params.stateLevyKobo > 0) {
        legs.push({
          idempotencyKey: `trip:settle:cash:levy:${params.tripId}`,
          debitAccountCode: commissionDueCode,
          creditAccountCode: SYSTEM_ACCOUNT_CODES.LAGOS_LEVY_PAYABLE,
          amountKobo: params.stateLevyKobo,
          tripId: params.tripId,
          reference: ref,
          metadata: { leg: "CASH_STATE_LEVY_ACCRUAL" }
        });
      }
    }

    return this.postJournal(legs);
  }

  /** Returns recent journal entries touching any of a user's ledger accounts */
  async getUserStatement(userId: string, limit = 30) {
    const accounts = await this.db
      .select()
      .from(ledgerAccounts)
      .where(eq(ledgerAccounts.ownerUserId, userId));

    if (accounts.length === 0) {
      return { accounts: [], entries: [] };
    }

    const accountIds = accounts.map((a) => a.id);
    const entries = await this.db
      .select()
      .from(ledgerEntries)
      .where(
        or(
          inArray(ledgerEntries.debitAccountId, accountIds),
          inArray(ledgerEntries.creditAccountId, accountIds)
        )
      )
      .orderBy(desc(ledgerEntries.createdAt))
      .limit(limit);

    return { accounts, entries };
  }

  /** Admin Reconciliation Summary + Global Zero-Sum Accounting Invariant Check */
  async getFinanceReconciliationSummary() {
    await this.ensureSystemAccounts();

    const [sumRow] = await this.db
      .select({
        totalSystemSumKobo: sql<string>`COALESCE(SUM(${ledgerAccounts.balanceKobo}), 0)`,
        totalAccounts: sql<string>`COUNT(*)`
      })
      .from(ledgerAccounts);

    const systemCodes = Object.values(SYSTEM_ACCOUNT_CODES);
    const systemAccounts = await this.db
      .select({
        code: ledgerAccounts.code,
        accountType: ledgerAccounts.accountType,
        balanceKobo: ledgerAccounts.balanceKobo
      })
      .from(ledgerAccounts)
      .where(inArray(ledgerAccounts.code, systemCodes));

    const balances: Record<string, number> = {};
    for (const acc of systemAccounts) {
      balances[acc.code] = Number(acc.balanceKobo);
    }

    const globalNetSumKobo = Number(sumRow?.totalSystemSumKobo ?? 0);

    return {
      invariantBalanced: globalNetSumKobo === 0,
      globalNetSumKobo,
      totalAccounts: Number(sumRow?.totalAccounts ?? 0),
      platformRevenueKobo: balances[SYSTEM_ACCOUNT_CODES.PLATFORM_REVENUE] ?? 0,
      stateLevyPayableKobo: balances[SYSTEM_ACCOUNT_CODES.LAGOS_LEVY_PAYABLE] ?? 0,
      tripEscrowHeldKobo: balances[SYSTEM_ACCOUNT_CODES.TRIP_ESCROW] ?? 0,
      paystackClearingKobo: balances[SYSTEM_ACCOUNT_CODES.PAYSTACK_CLEARING] ?? 0
    };
  }
}

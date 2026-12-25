import {
  bigint,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar
} from "drizzle-orm/pg-core";
import {
  ledgerAccountTypeEnum,
  paymentProviderEnum,
  paymentPurposeEnum,
  paymentTxStatusEnum
} from "./enums.js";
import { users } from "./identity.js";
import { trips } from "./rides.js";

export const ledgerAccounts = pgTable(
  "ledger_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** Null for platform-level system accounts (e.g. PLATFORM_REVENUE, STATE_LEVY_PAYABLE) */
    ownerUserId: uuid("owner_user_id").references(() => users.id),
    code: varchar("code", { length: 96 }).notNull().unique(),
    accountType: ledgerAccountTypeEnum("account_type").notNull(),
    currency: varchar("currency", { length: 8 }).notNull().default("NGN"),
    balanceKobo: bigint("balance_kobo", { mode: "number" }).notNull().default(0),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_ledger_accounts_owner_type").on(table.ownerUserId, table.accountType)
  ]
);

/**
 * Immutable double-entry accounting journal.
 * Every financial movement debits one account and credits another by an exact positive integer kobo amount.
 */
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    transactionGroupId: uuid("transaction_group_id").notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull().unique(),
    debitAccountId: uuid("debit_account_id")
      .notNull()
      .references(() => ledgerAccounts.id),
    creditAccountId: uuid("credit_account_id")
      .notNull()
      .references(() => ledgerAccounts.id),
    amountKobo: bigint("amount_kobo", { mode: "number" }).notNull(),
    tripId: uuid("trip_id").references(() => trips.id),
    reference: varchar("reference", { length: 128 }).notNull(),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_ledger_entries_group").on(table.transactionGroupId),
    index("idx_ledger_entries_trip").on(table.tripId),
    index("idx_ledger_entries_debit").on(table.debitAccountId, table.createdAt),
    index("idx_ledger_entries_credit").on(table.creditAccountId, table.createdAt)
  ]
);

/** External payment checkouts (Paystack now; Flutterwave add-on ready) */
export const paymentTransactions = pgTable(
  "payment_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reference: varchar("reference", { length: 128 }).notNull().unique(),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    provider: paymentProviderEnum("provider").notNull().default("PAYSTACK"),
    purpose: paymentPurposeEnum("purpose").notNull(),
    tripId: uuid("trip_id").references(() => trips.id),
    amountKobo: bigint("amount_kobo", { mode: "number" }).notNull(),
    currency: varchar("currency", { length: 8 }).notNull().default("NGN"),
    status: paymentTxStatusEnum("status").notNull().default("PENDING"),
    authorizationUrl: text("authorization_url"),
    providerPayload: jsonb("provider_payload"),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("idx_payment_tx_user_status").on(table.userId, table.status, table.createdAt)
  ]
);

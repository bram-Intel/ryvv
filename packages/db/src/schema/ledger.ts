import {
  bigint,
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uuid,
  varchar
} from "drizzle-orm/pg-core";
import { ledgerAccountTypeEnum } from "./enums.js";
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

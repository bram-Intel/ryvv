-- ============================================================================
-- RYVV Mobility Platform — Phase 4 Escrow & Payment Transactions Migration
-- ============================================================================

ALTER TYPE ledger_account_type ADD VALUE IF NOT EXISTS 'TRIP_ESCROW';

CREATE TYPE payment_provider AS ENUM ('PAYSTACK', 'FLUTTERWAVE');
CREATE TYPE payment_purpose AS ENUM ('RIDER_WALLET_TOPUP', 'DRIVER_COMMISSION_SETTLEMENT');
CREATE TYPE payment_tx_status AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');

CREATE TABLE payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference VARCHAR(128) NOT NULL UNIQUE,
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  provider payment_provider NOT NULL DEFAULT 'PAYSTACK',
  purpose payment_purpose NOT NULL,
  amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
  currency VARCHAR(8) NOT NULL DEFAULT 'NGN',
  status payment_tx_status NOT NULL DEFAULT 'PENDING',
  authorization_url TEXT,
  provider_payload JSONB,
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_payment_tx_user_status ON payment_transactions (user_id, status, created_at DESC);

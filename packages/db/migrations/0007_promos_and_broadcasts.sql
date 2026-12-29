-- Phase 5 Admin Growth: Rider Promo Codes & Multi-Channel Push/Email Broadcast Campaigns

CREATE TABLE IF NOT EXISTS promo_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) NOT NULL UNIQUE,
  description VARCHAR(180),
  discount_type VARCHAR(16) NOT NULL DEFAULT 'PERCENT', -- PERCENT | FIXED_KOBO
  discount_value INTEGER NOT NULL,
  max_discount_kobo INTEGER,
  max_uses INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  audience VARCHAR(24) NOT NULL DEFAULT 'ALL', -- ALL | NEW_RIDERS
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_promo_codes_active ON promo_codes (is_active, created_at DESC);

CREATE TABLE IF NOT EXISTS broadcast_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(140) NOT NULL,
  body TEXT NOT NULL,
  channels JSONB NOT NULL DEFAULT '["PUSH"]'::jsonb,
  audience VARCHAR(32) NOT NULL DEFAULT 'ALL', -- ALL | RIDERS | DRIVERS | APPROVED_DRIVERS
  target_count INTEGER NOT NULL DEFAULT 0,
  push_sent INTEGER NOT NULL DEFAULT 0,
  push_failed INTEGER NOT NULL DEFAULT 0,
  email_sent INTEGER NOT NULL DEFAULT 0,
  email_failed INTEGER NOT NULL DEFAULT 0,
  sent_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_broadcast_campaigns_created ON broadcast_campaigns (created_at DESC);

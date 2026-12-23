-- Phase 5D: Flexible Commission Engine (Promo, Introductory, Loyalty & Zero-Retroactive Trip Snapshots)
-- Additive & idempotent migration. Does NOT modify existing seeded commission rates or historical trips.

ALTER TABLE vehicle_categories
  ADD COLUMN IF NOT EXISTS promo_commission_bps INTEGER,
  ADD COLUMN IF NOT EXISTS promo_label VARCHAR(80),
  ADD COLUMN IF NOT EXISTS promo_starts_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS promo_ends_at TIMESTAMPTZ;

ALTER TABLE driver_profiles
  ADD COLUMN IF NOT EXISTS loyalty_commission_bps INTEGER,
  ADD COLUMN IF NOT EXISTS loyalty_label VARCHAR(80);

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS applied_commission_bps INTEGER,
  ADD COLUMN IF NOT EXISTS applied_commission_source VARCHAR(32);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_vehicle_categories_promo_commission_bps'
  ) THEN
    ALTER TABLE vehicle_categories
      ADD CONSTRAINT chk_vehicle_categories_promo_commission_bps
      CHECK (promo_commission_bps IS NULL OR (promo_commission_bps >= 0 AND promo_commission_bps <= 5000));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_driver_profiles_loyalty_commission_bps'
  ) THEN
    ALTER TABLE driver_profiles
      ADD CONSTRAINT chk_driver_profiles_loyalty_commission_bps
      CHECK (loyalty_commission_bps IS NULL OR (loyalty_commission_bps >= 0 AND loyalty_commission_bps <= 5000));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_trips_applied_commission_bps'
  ) THEN
    ALTER TABLE trips
      ADD CONSTRAINT chk_trips_applied_commission_bps
      CHECK (applied_commission_bps IS NULL OR (applied_commission_bps >= 0 AND applied_commission_bps <= 5000));
  END IF;
END $$;

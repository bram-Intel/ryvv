-- Phase 5E: MVP Payment Alignment (Direct Paystack Trip Payment + Transparent Digital Booking Fee + Lagos-First Launch)
-- Additive & idempotent. Preserves Abuja geometry/landmarks in DB with is_active = false for Phase 2 expansion.

ALTER TYPE payment_purpose ADD VALUE IF NOT EXISTS 'TRIP_PAYMENT';

ALTER TABLE service_zones
  ADD COLUMN IF NOT EXISTS digital_booking_fee_kobo INTEGER NOT NULL DEFAULT 15000;

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS rider_booking_fee_kobo INTEGER NOT NULL DEFAULT 0;

ALTER TABLE payment_transactions
  ADD COLUMN IF NOT EXISTS trip_id UUID REFERENCES trips(id);

UPDATE service_zones
  SET is_active = false, updated_at = NOW()
  WHERE slug = 'abuja';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_service_zones_digital_booking_fee_kobo'
  ) THEN
    ALTER TABLE service_zones
      ADD CONSTRAINT chk_service_zones_digital_booking_fee_kobo
      CHECK (digital_booking_fee_kobo >= 0 AND digital_booking_fee_kobo <= 100000);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_trips_rider_booking_fee_kobo'
  ) THEN
    ALTER TABLE trips
      ADD CONSTRAINT chk_trips_rider_booking_fee_kobo
      CHECK (rider_booking_fee_kobo >= 0 AND rider_booking_fee_kobo <= 100000);
  END IF;
END $$;

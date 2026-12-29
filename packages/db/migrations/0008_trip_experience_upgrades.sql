-- Migration 0008: Rider history soft-hide + structured chat message types (auto-greeting & call logs)
ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS rider_hidden_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_trips_rider_visible
  ON trips (rider_id, created_at DESC)
  WHERE rider_hidden_at IS NULL;

ALTER TABLE trip_messages
  ADD COLUMN IF NOT EXISTS message_type VARCHAR(24) NOT NULL DEFAULT 'TEXT';

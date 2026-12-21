-- ============================================================================
-- RYVV Mobility Platform — Phase 1 Core Schema (PostgreSQL 16 + PostGIS 3.4)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Enums
CREATE TYPE user_role AS ENUM ('RIDER', 'DRIVER', 'ADMIN', 'OPS', 'FINANCE');
CREATE TYPE otp_channel AS ENUM ('WHATSAPP', 'SMS', 'EMAIL');
CREATE TYPE otp_purpose AS ENUM ('LOGIN', 'VERIFY_PHONE', 'VERIFY_EMAIL', 'DELETE_ACCOUNT');
CREATE TYPE service_type AS ENUM ('RIDE', 'DELIVERY', 'FLIGHTS', 'LOGISTICS');
CREATE TYPE pricing_mode AS ENUM ('FIXED', 'BIDDING', 'HYBRID');
CREATE TYPE resolved_pricing_mode AS ENUM ('FIXED', 'BIDDING');
CREATE TYPE payment_method AS ENUM ('CASH', 'CARD', 'BANK_TRANSFER', 'WALLET');
CREATE TYPE driver_status AS ENUM (
  'PENDING_KYC',
  'UNDER_REVIEW',
  'APPROVED',
  'DOCS_EXPIRED',
  'SUSPENDED',
  'REJECTED'
);
CREATE TYPE document_status AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED');
CREATE TYPE trip_status AS ENUM (
  'REQUESTED',
  'BIDDING_OPEN',
  'DISPATCHING',
  'ACCEPTED',
  'DRIVER_ARRIVED',
  'IN_PROGRESS',
  'REDISPATCHING',
  'COMPLETED',
  'DISPUTED',
  'CANCELLED_BY_RIDER',
  'CANCELLED_BY_DRIVER',
  'EXPIRED',
  'NO_DRIVER_FOUND'
);
CREATE TYPE offer_status AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'WITHDRAWN');
CREATE TYPE ledger_account_type AS ENUM (
  'USER_WALLET',
  'DRIVER_EARNINGS',
  'DRIVER_COMMISSION_DUE',
  'PLATFORM_REVENUE',
  'STATE_LEVY_PAYABLE',
  'PAYSTACK_CLEARING',
  'CASH_CLEARING'
);
CREATE TYPE incident_severity AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL_SOS');
CREATE TYPE incident_status AS ENUM ('OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED');

-- 2. Identity & Sessions
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164 VARCHAR(20) UNIQUE,
  email VARCHAR(255) UNIQUE,
  phone_verified_at TIMESTAMPTZ,
  email_verified_at TIMESTAMPTZ,
  full_name VARCHAR(120),
  avatar_url TEXT,
  role user_role NOT NULL DEFAULT 'RIDER',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_users_contact CHECK (phone_e164 IS NOT NULL OR email IS NOT NULL)
);
CREATE INDEX idx_users_role_active ON users (role, is_active);

CREATE TABLE otp_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target VARCHAR(255) NOT NULL,
  channel otp_channel NOT NULL,
  purpose otp_purpose NOT NULL DEFAULT 'LOGIN',
  code_hash VARCHAR(128) NOT NULL,
  salt VARCHAR(64) NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_otp_challenges_target_created ON otp_challenges (target, created_at DESC);

CREATE TABLE refresh_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id UUID NOT NULL,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  device_info VARCHAR(255),
  ip_address VARCHAR(64),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  replaced_by_session_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_refresh_sessions_user ON refresh_sessions (user_id);
CREATE INDEX idx_refresh_sessions_family ON refresh_sessions (family_id);

-- 3. Service Zones (PostGIS) & Categories
CREATE TABLE service_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  state_code VARCHAR(16) NOT NULL,
  country_code VARCHAR(4) NOT NULL DEFAULT 'NG',
  currency VARCHAR(8) NOT NULL DEFAULT 'NGN',
  pricing_mode pricing_mode NOT NULL DEFAULT 'BIDDING',
  boundary_geojson JSONB NOT NULL,
  boundary_geom geometry(Polygon, 4326) NOT NULL,
  state_levy_kobo INTEGER NOT NULL DEFAULT 0 CHECK (state_levy_kobo >= 0),
  driver_debt_ceiling_kobo INTEGER NOT NULL DEFAULT 1000000 CHECK (driver_debt_ceiling_kobo >= 0),
  required_kyc_docs JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- O(log Z) R-Tree spatial index for ST_Contains pickup lookup
CREATE INDEX idx_service_zones_boundary_geom ON service_zones USING GIST (boundary_geom);

CREATE TABLE vehicle_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES service_zones(id) ON DELETE CASCADE,
  service_type service_type NOT NULL DEFAULT 'RIDE',
  code VARCHAR(32) NOT NULL,
  name VARCHAR(80) NOT NULL,
  pricing_mode_override resolved_pricing_mode,
  base_fare_kobo INTEGER NOT NULL CHECK (base_fare_kobo >= 0),
  per_km_kobo INTEGER NOT NULL CHECK (per_km_kobo >= 0),
  per_minute_kobo INTEGER NOT NULL CHECK (per_minute_kobo >= 0),
  min_fare_kobo INTEGER NOT NULL CHECK (min_fare_kobo > 0),
  commission_bps INTEGER NOT NULL DEFAULT 1500 CHECK (commission_bps BETWEEN 0 AND 5000),
  min_bid_ratio_bps INTEGER NOT NULL DEFAULT 7500 CHECK (min_bid_ratio_bps BETWEEN 3000 AND 10000),
  surge_bps INTEGER NOT NULL DEFAULT 10000 CHECK (surge_bps BETWEEN 10000 AND 30000),
  seat_capacity INTEGER NOT NULL DEFAULT 4 CHECK (seat_capacity > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX uq_vehicle_categories_zone_service_code
  ON vehicle_categories (zone_id, service_type, code);

CREATE TABLE cached_places (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES service_zones(id) ON DELETE CASCADE,
  name VARCHAR(180) NOT NULL,
  address VARCHAR(255) NOT NULL,
  place_id VARCHAR(128) UNIQUE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_cached_places_zone ON cached_places (zone_id);
CREATE INDEX idx_cached_places_name_trgm ON cached_places USING GIN (name gin_trgm_ops);
CREATE INDEX idx_cached_places_address_trgm ON cached_places USING GIN (address gin_trgm_ops);

-- 4. Drivers, Vehicles & Dynamic KYC
CREATE TABLE driver_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  zone_id UUID NOT NULL REFERENCES service_zones(id),
  status driver_status NOT NULL DEFAULT 'PENDING_KYC',
  rating_avg NUMERIC(3, 2) NOT NULL DEFAULT 5.00,
  rating_count INTEGER NOT NULL DEFAULT 0,
  acceptance_rate NUMERIC(4, 3) NOT NULL DEFAULT 1.000,
  completed_trips_count INTEGER NOT NULL DEFAULT 0,
  is_online BOOLEAN NOT NULL DEFAULT FALSE,
  last_seen_at TIMESTAMPTZ,
  approved_by_user_id UUID REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  suspension_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_driver_profiles_zone_status_online
  ON driver_profiles (zone_id, status, is_online);

CREATE TABLE vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id UUID NOT NULL REFERENCES driver_profiles(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES vehicle_categories(id),
  make VARCHAR(64) NOT NULL,
  model VARCHAR(64) NOT NULL,
  year INTEGER NOT NULL CHECK (year >= 1995),
  color VARCHAR(32) NOT NULL,
  plate_number VARCHAR(24) NOT NULL UNIQUE,
  engine_cc INTEGER,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_vehicles_driver ON vehicles (driver_id);

CREATE TABLE driver_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id UUID NOT NULL REFERENCES driver_profiles(id) ON DELETE CASCADE,
  doc_type VARCHAR(64) NOT NULL,
  doc_number VARCHAR(120),
  storage_key TEXT NOT NULL,
  status document_status NOT NULL DEFAULT 'PENDING',
  expires_at TIMESTAMPTZ,
  reviewed_by_user_id UUID REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_driver_documents_driver ON driver_documents (driver_id);
CREATE INDEX idx_driver_documents_expires_at ON driver_documents (expires_at, status);

-- 5. Trips, Dual-Pricing Offers & Events
CREATE TABLE trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key UUID NOT NULL UNIQUE,
  service_type service_type NOT NULL DEFAULT 'RIDE',
  zone_id UUID NOT NULL REFERENCES service_zones(id),
  category_id UUID NOT NULL REFERENCES vehicle_categories(id),
  rider_id UUID NOT NULL REFERENCES users(id),
  driver_id UUID REFERENCES driver_profiles(id),
  status trip_status NOT NULL DEFAULT 'REQUESTED',
  version INTEGER NOT NULL DEFAULT 1,
  pricing_mode resolved_pricing_mode NOT NULL,
  payment_method payment_method NOT NULL DEFAULT 'CASH',
  pickup_lat DOUBLE PRECISION NOT NULL,
  pickup_lng DOUBLE PRECISION NOT NULL,
  pickup_address VARCHAR(255) NOT NULL,
  dropoff_lat DOUBLE PRECISION NOT NULL,
  dropoff_lng DOUBLE PRECISION NOT NULL,
  dropoff_address VARCHAR(255) NOT NULL,
  estimated_distance_m INTEGER NOT NULL CHECK (estimated_distance_m >= 0),
  estimated_duration_s INTEGER NOT NULL CHECK (estimated_duration_s >= 0),
  recommended_fare_kobo INTEGER NOT NULL CHECK (recommended_fare_kobo > 0),
  proposed_fare_kobo INTEGER NOT NULL CHECK (proposed_fare_kobo > 0),
  agreed_fare_kobo INTEGER CHECK (agreed_fare_kobo IS NULL OR agreed_fare_kobo > 0),
  final_fare_kobo INTEGER CHECK (final_fare_kobo IS NULL OR final_fare_kobo >= 0),
  platform_commission_kobo INTEGER,
  state_levy_kobo INTEGER,
  driver_net_kobo INTEGER,
  pickup_pin VARCHAR(6),
  notes TEXT,
  cancellation_reason TEXT,
  cancelled_by_role user_role,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMPTZ,
  arrived_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_trips_rider_status ON trips (rider_id, status);
CREATE INDEX idx_trips_driver_status ON trips (driver_id, status);
CREATE INDEX idx_trips_zone_status_created ON trips (zone_id, status, created_at DESC);

CREATE TABLE trip_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key UUID NOT NULL UNIQUE,
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  driver_id UUID NOT NULL REFERENCES driver_profiles(id),
  offered_fare_kobo INTEGER NOT NULL CHECK (offered_fare_kobo > 0),
  eta_seconds INTEGER NOT NULL CHECK (eta_seconds > 0),
  status offer_status NOT NULL DEFAULT 'PENDING',
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_trip_offers_trip_status ON trip_offers (trip_id, status);
CREATE INDEX idx_trip_offers_expires ON trip_offers (expires_at, status);

CREATE TABLE trip_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  from_status trip_status,
  to_status trip_status NOT NULL,
  actor_user_id UUID REFERENCES users(id),
  actor_role user_role,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_trip_events_trip_created ON trip_events (trip_id, created_at ASC);

-- 6. Immutable Double-Entry Ledger
CREATE TABLE ledger_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID REFERENCES users(id),
  code VARCHAR(96) NOT NULL UNIQUE,
  account_type ledger_account_type NOT NULL,
  currency VARCHAR(8) NOT NULL DEFAULT 'NGN',
  balance_kobo BIGINT NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_ledger_accounts_owner_type ON ledger_accounts (owner_user_id, account_type);

CREATE TABLE ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_group_id UUID NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  debit_account_id UUID NOT NULL REFERENCES ledger_accounts(id),
  credit_account_id UUID NOT NULL REFERENCES ledger_accounts(id),
  amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
  trip_id UUID REFERENCES trips(id),
  reference VARCHAR(128) NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_ledger_distinct_accounts CHECK (debit_account_id <> credit_account_id)
);
CREATE INDEX idx_ledger_entries_group ON ledger_entries (transaction_group_id);
CREATE INDEX idx_ledger_entries_trip ON ledger_entries (trip_id);
CREATE INDEX idx_ledger_entries_debit ON ledger_entries (debit_account_id, created_at DESC);
CREATE INDEX idx_ledger_entries_credit ON ledger_entries (credit_account_id, created_at DESC);

-- 7. Immutable Audit Logs & Safety Incidents
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id),
  actor_role user_role,
  action VARCHAR(128) NOT NULL,
  resource_type VARCHAR(64) NOT NULL,
  resource_id VARCHAR(128),
  before_state JSONB,
  after_state JSONB,
  ip_address VARCHAR(64),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_actor_created ON audit_logs (actor_user_id, created_at DESC);
CREATE INDEX idx_audit_logs_resource ON audit_logs (resource_type, resource_id);

CREATE TABLE incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID REFERENCES trips(id),
  reporter_user_id UUID NOT NULL REFERENCES users(id),
  severity incident_severity NOT NULL DEFAULT 'MEDIUM',
  category VARCHAR(64) NOT NULL,
  description TEXT NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  status incident_status NOT NULL DEFAULT 'OPEN',
  resolved_by_user_id UUID REFERENCES users(id),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_incidents_status_severity ON incidents (status, severity, created_at DESC);

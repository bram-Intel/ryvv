-- RYVV PostgreSQL Bootstrap Extensions
-- PostGIS: Lagos / Abuja service zone polygons & spatial queries
-- pg_trgm: Fast fuzzy landmark search cache (reduces Google Places API spend)
-- pgcrypto: Cryptographically secure UUID v4 / token hashing

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

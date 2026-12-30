import { decodePolyline, haversineDistanceMeters, type GeoPoint } from "@ryvv/shared";
import type { Redis } from "ioredis";

export interface ComputedRoute {
  distanceMeters: number;
  durationSeconds: number;
  polyline: string | null;
  points: GeoPoint[];
  source: "osrm" | "cache" | "fallback";
}

const ROUTE_CACHE_TTL_SECONDS = 900; // 15 minutes
const L1_TTL_MS = 900_000;
const L1_MAX_ENTRIES = 500;
const OSRM_TIMEOUT_MS = 1_500;

/**
 * Bounded O(1) In-Memory LRU Cache (L1) backed by JS Map insertion order.
 * Eliminates Redis TCP RTT on repeat route lookups during active trips and fare browsing.
 */
const l1RouteCache = new Map<string, { value: ComputedRoute; expiresAtMs: number }>();

/**
 * Single-flight in-flight deduplication map: collapses concurrent OSRM misses for the same
 * origin/destination into a single upstream HTTP call (zero cache stampede).
 */
const inFlightRoutes = new Map<string, Promise<ComputedRoute>>();

function l1Get(key: string): ComputedRoute | null {
  const entry = l1RouteCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAtMs) {
    l1RouteCache.delete(key);
    return null;
  }
  // Refresh LRU recency in O(1)
  l1RouteCache.delete(key);
  l1RouteCache.set(key, entry);
  return entry.value;
}

function l1Set(key: string, value: ComputedRoute): void {
  if (l1RouteCache.has(key)) {
    l1RouteCache.delete(key);
  } else if (l1RouteCache.size >= L1_MAX_ENTRIES) {
    const oldestKey = l1RouteCache.keys().next().value;
    if (oldestKey !== undefined) {
      l1RouteCache.delete(oldestKey);
    }
  }
  l1RouteCache.set(key, { value, expiresAtMs: Date.now() + L1_TTL_MS });
}

function fallbackRoute(pickup: GeoPoint, dropoff: GeoPoint, zoneSlug: string): ComputedRoute {
  const straightMeters = haversineDistanceMeters(pickup, dropoff);
  const roadMeters = Math.max(500, Math.round(straightMeters * 1.28));
  const avgSpeedMps = zoneSlug === "lagos" ? 6.67 : 10.55;
  const durationSeconds = Math.max(180, Math.round(roadMeters / avgSpeedMps));
  return {
    distanceMeters: roadMeters,
    durationSeconds,
    polyline: null,
    points: [pickup, dropoff],
    source: "fallback"
  };
}

function cacheKey(pickup: GeoPoint, dropoff: GeoPoint): string {
  return `route:v1:${pickup.lat.toFixed(4)},${pickup.lng.toFixed(4)}:${dropoff.lat.toFixed(4)},${dropoff.lng.toFixed(4)}`;
}

/**
 * Computes road-snapped polylines & traffic-calibrated duration with a 3-tier $0-first strategy:
 * 1. L1 in-memory O(1) LRU hit -> <0.1ms, $0
 * 2. L2 Redis 15-min cache hit -> <2ms, $0
 * 3. Single-flight OSRM driving route (1.5s timeout) -> real Lagos road-snapped curves, $0
 * 4. Traffic-calibrated Haversine fallback -> guaranteed reliability offline & in CI tests
 */
export async function computeRoadRoute(params: {
  redis: Redis;
  pickup: GeoPoint;
  dropoff: GeoPoint;
  zoneSlug: string;
}): Promise<ComputedRoute> {
  const { redis, pickup, dropoff, zoneSlug } = params;

  // Keep unit/integration tests 100% deterministic with zero external HTTP calls
  if (process.env.NODE_ENV === "test") {
    return fallbackRoute(pickup, dropoff, zoneSlug);
  }

  const key = cacheKey(pickup, dropoff);

  // Tier 1: O(1) in-process LRU
  const l1Hit = l1Get(key);
  if (l1Hit) {
    return { ...l1Hit, source: "cache" };
  }

  // Coalesce concurrent requests for the exact same route
  const existingFlight = inFlightRoutes.get(key);
  if (existingFlight) {
    return existingFlight;
  }

  const task = (async (): Promise<ComputedRoute> => {
    // Tier 2: Shared Redis cache
    try {
      const cached = await redis.get(key);
      if (cached) {
        const parsed = JSON.parse(cached) as ComputedRoute;
        if (parsed.points?.length >= 2) {
          const hit: ComputedRoute = { ...parsed, source: "cache" };
          l1Set(key, hit);
          return hit;
        }
      }
    } catch {
      // proceed without cache
    }

    // Tier 3: OSRM driving route with strict 1.5s budget
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);
    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${pickup.lng},${pickup.lat};${dropoff.lng},${dropoff.lat}?overview=full&geometries=polyline`;
      const res = await fetch(url, { signal: controller.signal });

      if (res.ok) {
        const json = (await res.json()) as {
          code?: string;
          routes?: Array<{ distance?: number; duration?: number; geometry?: string }>;
        };
        const best = json.routes?.[0];
        if (json.code === "Ok" && best?.distance && best?.duration && best?.geometry) {
          const points = decodePolyline(best.geometry);
          // Lagos real-world traffic calibration factor (OSRM free-flow × 1.35)
          const trafficFactor = zoneSlug === "lagos" ? 1.35 : 1.15;
          const computed: ComputedRoute = {
            distanceMeters: Math.max(500, Math.round(best.distance)),
            durationSeconds: Math.max(180, Math.round(best.duration * trafficFactor)),
            polyline: best.geometry,
            points: points.length >= 2 ? points : [pickup, dropoff],
            source: "osrm"
          };
          l1Set(key, computed);
          void redis
            .set(key, JSON.stringify(computed), "EX", ROUTE_CACHE_TTL_SECONDS)
            .catch(() => undefined);
          return computed;
        }
      }
    } catch {
      // Graceful fallback when OSRM times out or network is restricted
    } finally {
      clearTimeout(timer);
    }

    return fallbackRoute(pickup, dropoff, zoneSlug);
  })();

  inFlightRoutes.set(key, task);
  try {
    return await task;
  } finally {
    inFlightRoutes.delete(key);
  }
}

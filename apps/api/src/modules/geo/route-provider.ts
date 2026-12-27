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
 * Computes road-snapped polylines & traffic-calibrated duration with a $0-first strategy:
 * 1. Redis 15-min cache hit -> <2ms, $0
 * 2. OSRM driving route (2.2s timeout) -> real Lagos road-snapped curves, $0
 * 3. Traffic-calibrated Haversine fallback -> guaranteed reliability offline & in CI tests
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
  try {
    const cached = await redis.get(key);
    if (cached) {
      const parsed = JSON.parse(cached) as ComputedRoute;
      if (parsed.points?.length >= 2) {
        return { ...parsed, source: "cache" };
      }
    }
  } catch {
    // proceed without cache
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2_200);
    const url = `https://router.project-osrm.org/route/v1/driving/${pickup.lng},${pickup.lat};${dropoff.lng},${dropoff.lat}?overview=full&geometries=polyline`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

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
        await redis.set(key, JSON.stringify(computed), "EX", ROUTE_CACHE_TTL_SECONDS).catch(() => undefined);
        return computed;
      }
    }
  } catch {
    // Graceful fallback when OSRM times out or network is restricted
  }

  return fallbackRoute(pickup, dropoff, zoneSlug);
}

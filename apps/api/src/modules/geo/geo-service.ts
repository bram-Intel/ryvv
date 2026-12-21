import {
  DEFAULT_RANKER_WEIGHTS,
  isPlausibleMovement,
  selectTopKDrivers,
  type DriverMatchCandidate,
  type RankedDriverCandidate,
  type RankerWeights
} from "@ryvv/shared";
import type { Redis } from "ioredis";

export interface LiveDriverMetadata {
  driverId: string;
  zoneId: string;
  categoryId: string;
  lat: number;
  lng: number;
  heading?: number;
  rating: number;
  acceptanceRate: number;
  idleSinceMs: number;
  updatedAtMs: number;
  busy: boolean;
}

export interface LocationIngestResult {
  accepted: boolean;
  spoofFlagged: boolean;
  speedKmh: number;
  distanceMeters: number;
}

const DRIVER_HEARTBEAT_TTL_SECONDS = 45;

function geoZoneKey(zoneId: string): string {
  return `geo:drivers:zone:${zoneId}`;
}

function geoCategoryKey(zoneId: string, categoryId: string): string {
  return `geo:drivers:zone:${zoneId}:cat:${categoryId}`;
}

function driverStateKey(driverId: string): string {
  return `driver:live:${driverId}`;
}

function driverSpoofKey(driverId: string): string {
  return `driver:spoof:${driverId}`;
}

/**
 * High-throughput Redis Geospatial Driver Tracking & Top-K Matching Engine.
 * - O(log N) GPS writes via Redis GEOADD
 * - O(1) anti-GPS-spoofing velocity check
 * - Automatic ghost-driver eviction via 45s heartbeat TTL
 * - O(N_cell + log M + D log K) nearby driver discovery + Min-Heap ranking
 */
export class GeoMatchingService {
  constructor(private readonly redis: Redis) {}

  /**
   * Ingests a driver GPS ping, checks for GPS spoofing, and refreshes Redis GEO + 45s heartbeat.
   */
  async updateDriverLocation(input: {
    driverId: string;
    zoneId: string;
    categoryId: string;
    lat: number;
    lng: number;
    heading?: number;
    timestampMs: number;
    rating: number;
    acceptanceRate: number;
    idleSinceMs?: number;
    busy?: boolean;
  }): Promise<LocationIngestResult> {
    const stateKey = driverStateKey(input.driverId);
    const prevRaw = await this.redis.get(stateKey);

    let spoofFlagged = false;
    let speedKmh = 0;
    let distanceMeters = 0;
    let idleSinceMs = input.idleSinceMs ?? input.timestampMs;
    let busy = input.busy ?? false;

    if (prevRaw) {
      const prev = JSON.parse(prevRaw) as LiveDriverMetadata;
      idleSinceMs = input.idleSinceMs ?? prev.idleSinceMs;
      busy = input.busy ?? prev.busy;

      const check = isPlausibleMovement(
        { lat: prev.lat, lng: prev.lng, timestampMs: prev.updatedAtMs },
        { lat: input.lat, lng: input.lng, timestampMs: input.timestampMs }
      );
      speedKmh = check.speedKmh;
      distanceMeters = check.distanceMeters;

      if (!check.plausible) {
        spoofFlagged = true;
        await this.redis.incr(driverSpoofKey(input.driverId));
        await this.redis.expire(driverSpoofKey(input.driverId), 3600);
        return { accepted: false, spoofFlagged, speedKmh, distanceMeters };
      }
    }

    const metadata: LiveDriverMetadata = {
      driverId: input.driverId,
      zoneId: input.zoneId,
      categoryId: input.categoryId,
      lat: input.lat,
      lng: input.lng,
      heading: input.heading,
      rating: input.rating,
      acceptanceRate: input.acceptanceRate,
      idleSinceMs,
      updatedAtMs: input.timestampMs,
      busy
    };

    const pipeline = this.redis.pipeline();
    pipeline.geoadd(geoZoneKey(input.zoneId), input.lng, input.lat, input.driverId);
    pipeline.geoadd(
      geoCategoryKey(input.zoneId, input.categoryId),
      input.lng,
      input.lat,
      input.driverId
    );
    pipeline.set(stateKey, JSON.stringify(metadata), "EX", DRIVER_HEARTBEAT_TTL_SECONDS);
    await pipeline.exec();

    return { accepted: true, spoofFlagged: false, speedKmh, distanceMeters };
  }

  /** Removes driver immediately from active geo indices (on offline, suspension, or doc expiry). */
  async removeDriver(driverId: string, zoneId: string, categoryId?: string): Promise<void> {
    const pipeline = this.redis.pipeline();
    pipeline.zrem(geoZoneKey(zoneId), driverId);
    if (categoryId) {
      pipeline.zrem(geoCategoryKey(zoneId, categoryId), driverId);
    }
    pipeline.del(driverStateKey(driverId));
    await pipeline.exec();
  }

  /** Marks an online driver as busy/available during an active trip without losing GPS tracking. */
  async setDriverBusy(driverId: string, busy: boolean): Promise<void> {
    const stateKey = driverStateKey(driverId);
    const raw = await this.redis.get(stateKey);
    if (!raw) return;
    const state = JSON.parse(raw) as LiveDriverMetadata;
    state.busy = busy;
    if (!busy) {
      state.idleSinceMs = Date.now();
    }
    await this.redis.set(stateKey, JSON.stringify(state), "EX", DRIVER_HEARTBEAT_TTL_SECONDS);
  }

  /** Returns live state for a single driver if heartbeat is still fresh. */
  async getLiveDriver(driverId: string): Promise<LiveDriverMetadata | null> {
    const raw = await this.redis.get(driverStateKey(driverId));
    return raw ? (JSON.parse(raw) as LiveDriverMetadata) : null;
  }

  /**
   * Finds and ranks Top-K available drivers near pickup using Redis GEOSEARCH + O(D log K) Min-Heap.
   * Lazily prunes expired/ghost driver IDs whose 45s heartbeat expired.
   */
  async findTopNearbyDrivers(params: {
    zoneId: string;
    categoryId?: string;
    lat: number;
    lng: number;
    radiusMeters?: number;
    topK?: number;
    maxScanCount?: number;
    excludeDriverIds?: ReadonlySet<string>;
    weights?: RankerWeights;
  }): Promise<RankedDriverCandidate[]> {
    const radiusMeters = params.radiusMeters ?? 6_000;
    const topK = params.topK ?? 10;
    const maxScanCount = params.maxScanCount ?? 200;
    const key = params.categoryId
      ? geoCategoryKey(params.zoneId, params.categoryId)
      : geoZoneKey(params.zoneId);

    const rawMatches = (await this.redis.call(
      "GEOSEARCH",
      key,
      "FROMLONLAT",
      String(params.lng),
      String(params.lat),
      "BYRADIUS",
      String(radiusMeters),
      "m",
      "WITHDIST",
      "ASC",
      "COUNT",
      String(maxScanCount)
    )) as [string, string][];

    if (!rawMatches || rawMatches.length === 0) return [];

    const stateKeys = rawMatches.map(([driverId]) => driverStateKey(driverId));
    const states = await this.redis.mget(...stateKeys);

    const nowMs = Date.now();
    const candidates: DriverMatchCandidate[] = [];
    const staleIds: string[] = [];

    for (let i = 0; i < rawMatches.length; i++) {
      const [driverId, distStr] = rawMatches[i]!;
      const rawState = states[i];

      if (!rawState) {
        staleIds.push(driverId);
        continue;
      }

      if (params.excludeDriverIds?.has(driverId)) continue;

      const meta = JSON.parse(rawState) as LiveDriverMetadata;
      if (meta.busy) continue;

      candidates.push({
        driverId,
        distanceMeters: Number.parseFloat(distStr),
        rating: meta.rating,
        acceptanceRate: meta.acceptanceRate,
        idleSeconds: Math.max(0, Math.floor((nowMs - meta.idleSinceMs) / 1_000))
      });
    }

    // Lazy background prune of expired ghost drivers
    if (staleIds.length > 0) {
      await this.redis.zrem(key, ...staleIds);
    }

    const weights: RankerWeights = params.weights ?? {
      ...DEFAULT_RANKER_WEIGHTS,
      maxRadiusMeters: radiusMeters
    };

    return selectTopKDrivers(candidates, topK, weights);
  }
}

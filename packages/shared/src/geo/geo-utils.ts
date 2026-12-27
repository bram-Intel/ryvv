/**
 * Geospatial primitives, anti-GPS-spoofing guard, and O(D log K) Min-Heap Top-K Driver Ranker.
 */

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface TimedGeoPoint extends GeoPoint {
  timestampMs: number;
}

export interface DriverMatchCandidate {
  driverId: string;
  distanceMeters: number;
  /** Rating on a 1.0 - 5.0 scale */
  rating: number;
  /** Acceptance rate on a 0.0 - 1.0 scale */
  acceptanceRate: number;
  /** Seconds idle since last completed trip (for fairness boost) */
  idleSeconds: number;
}

export interface RankedDriverCandidate extends DriverMatchCandidate {
  /** Higher score = better match */
  score: number;
}

export interface RankerWeights {
  distanceWeight: number;
  ratingWeight: number;
  acceptanceWeight: number;
  fairnessWeight: number;
  maxRadiusMeters: number;
}

const EARTH_RADIUS_METERS = 6_371_000;
const DEG_TO_RAD = Math.PI / 180;

export const DEFAULT_RANKER_WEIGHTS: RankerWeights = {
  distanceWeight: 0.55,
  ratingWeight: 0.2,
  acceptanceWeight: 0.15,
  fairnessWeight: 0.1,
  maxRadiusMeters: 6_000
};

/** O(1) Great-circle distance using Haversine formula. */
export function haversineDistanceMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * O(1) Anti-GPS-spoofing filter.
 * Rejects impossible teleports (e.g., fake GPS apps jumping across Lagos in 2 seconds).
 */
export function isPlausibleMovement(
  prev: TimedGeoPoint,
  next: TimedGeoPoint,
  maxSpeedKmh = 180
): { plausible: boolean; speedKmh: number; distanceMeters: number } {
  const deltaSeconds = (next.timestampMs - prev.timestampMs) / 1_000;
  const distanceMeters = haversineDistanceMeters(prev, next);

  if (deltaSeconds <= 0) {
    return { plausible: distanceMeters < 25, speedKmh: 0, distanceMeters };
  }

  // Allow small GPS jitter (< 50m) even over 1-second intervals
  if (distanceMeters <= 50) {
    return { plausible: true, speedKmh: (distanceMeters / deltaSeconds) * 3.6, distanceMeters };
  }

  const speedKmh = (distanceMeters / deltaSeconds) * 3.6;
  return {
    plausible: speedKmh <= maxSpeedKmh,
    speedKmh,
    distanceMeters
  };
}

/** Computes a normalized [0..1] composite dispatch score for a candidate driver. */
export function scoreDriverCandidate(
  candidate: DriverMatchCandidate,
  weights: RankerWeights = DEFAULT_RANKER_WEIGHTS
): number {
  const proximityScore = Math.max(0, 1 - candidate.distanceMeters / weights.maxRadiusMeters);
  const ratingScore = Math.min(1, Math.max(0, (candidate.rating - 1) / 4));
  const acceptanceScore = Math.min(1, Math.max(0, candidate.acceptanceRate));
  // Cap fairness boost at 30 minutes idle
  const fairnessScore = Math.min(1, Math.max(0, candidate.idleSeconds / 1_800));

  return (
    proximityScore * weights.distanceWeight +
    ratingScore * weights.ratingWeight +
    acceptanceScore * weights.acceptanceWeight +
    fairnessScore * weights.fairnessWeight
  );
}

/**
 * Selects the top K highest-scoring drivers in O(D log K) time and O(K) auxiliary space
 * using a binary Min-Heap (instead of O(D log D) full-city sorting).
 * Returned array is ordered descending (best driver first).
 */
export function selectTopKDrivers(
  candidates: readonly DriverMatchCandidate[],
  k: number,
  weights: RankerWeights = DEFAULT_RANKER_WEIGHTS
): RankedDriverCandidate[] {
  if (k <= 0 || candidates.length === 0) return [];

  const heap: RankedDriverCandidate[] = [];

  const siftUp = (idx: number): void => {
    let i = idx;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      const current = heap[i]!;
      const parentItem = heap[parent]!;
      if (current.score >= parentItem.score) break;
      heap[i] = parentItem;
      heap[parent] = current;
      i = parent;
    }
  };

  const siftDown = (idx: number): void => {
    let i = idx;
    const n = heap.length;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;

      if (left < n && heap[left]!.score < heap[smallest]!.score) {
        smallest = left;
      }
      if (right < n && heap[right]!.score < heap[smallest]!.score) {
        smallest = right;
      }
      if (smallest === i) break;

      const tmp = heap[i]!;
      heap[i] = heap[smallest]!;
      heap[smallest] = tmp;
      i = smallest;
    }
  };

  for (const candidate of candidates) {
    const scored: RankedDriverCandidate = {
      ...candidate,
      score: scoreDriverCandidate(candidate, weights)
    };

    if (heap.length < k) {
      heap.push(scored);
      siftUp(heap.length - 1);
    } else if (scored.score > heap[0]!.score) {
      heap[0] = scored;
      siftDown(0);
    }
  }

  return heap.sort((a, b) => b.score - a.score);
}

/**
 * Decodes a Google / OSRM encoded polyline5 string into GeoPoint coordinates in O(N) time.
 */
export function decodePolyline(encoded: string): GeoPoint[] {
  const points: GeoPoint[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dlat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    result = 0;
    shift = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dlng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }

  return points;
}

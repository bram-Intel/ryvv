import { describe, expect, it } from "vitest";
import {
  haversineDistanceMeters,
  isPlausibleMovement,
  selectTopKDrivers,
  type DriverMatchCandidate
} from "./geo-utils.js";

describe("Geospatial Utilities & Top-K Driver Ranker", () => {
  it("computes realistic Lagos Lekki-to-VI distance via Haversine", () => {
    const lekkiPhase1 = { lat: 6.4474, lng: 3.4723 };
    const victoriaIsland = { lat: 6.4281, lng: 3.4219 };
    const meters = haversineDistanceMeters(lekkiPhase1, victoriaIsland);

    expect(meters).toBeGreaterThan(5_500);
    expect(meters).toBeLessThan(6_500);
  });

  it("flags impossible GPS spoofing teleports", () => {
    const lekki = { lat: 6.4474, lng: 3.4723, timestampMs: 1_000_000 };
    const ikeja = { lat: 6.6018, lng: 3.3515, timestampMs: 1_005_000 }; // ~22 km in 5s!

    const spoofCheck = isPlausibleMovement(lekki, ikeja);
    expect(spoofCheck.plausible).toBe(false);
    expect(spoofCheck.speedKmh).toBeGreaterThan(1_000);
  });

  it("accepts normal urban vehicle movement", () => {
    const p1 = { lat: 6.4474, lng: 3.4723, timestampMs: 1_000_000 };
    const p2 = { lat: 6.4484, lng: 3.4723, timestampMs: 1_010_000 }; // ~111m in 10s ≈ 40 km/h

    expect(isPlausibleMovement(p1, p2).plausible).toBe(true);
  });

  it("selects exact Top-K drivers in descending score order in O(D log K)", () => {
    const candidates: DriverMatchCandidate[] = Array.from({ length: 1_000 }, (_, i) => ({
      driverId: `driver-${i}`,
      distanceMeters: (i * 17) % 5_500,
      rating: 3.5 + ((i % 15) / 10),
      acceptanceRate: 0.5 + ((i % 50) / 100),
      idleSeconds: (i * 37) % 1_800
    }));

    const top5 = selectTopKDrivers(candidates, 5);
    expect(top5).toHaveLength(5);

    // Must be strictly non-increasing
    for (let i = 1; i < top5.length; i++) {
      expect(top5[i - 1]!.score).toBeGreaterThanOrEqual(top5[i]!.score);
    }

    // Must match full-sort ground truth
    const fullSorted = selectTopKDrivers(candidates, candidates.length);
    expect(top5.map((d) => d.driverId)).toEqual(fullSorted.slice(0, 5).map((d) => d.driverId));
  });
});

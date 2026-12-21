import { describe, expect, it } from "vitest";
import {
  calculateFareEstimate,
  computeSettlementSplit,
  formatNgnFromKobo,
  validateBidProposal,
  type ZonePricingRule
} from "./fare-calculator.js";

const LAGOS_ECONOMY_RULE: ZonePricingRule = {
  baseFareKobo: 100_000, // ₦1,000
  perKmKobo: 25_000, // ₦250/km
  perMinuteKobo: 5_000, // ₦50/min
  minFareKobo: 200_000, // ₦2,000
  commissionBps: 1_500, // 15%
  stateLevyKobo: 2_000, // ₦20 Lagos Road Improvement Fund
  minBidRatioBps: 7_500, // 75% floor
  roundingStepKobo: 5_000 // ₦50 steps
};

describe("Integer-Kobo Fare & Settlement Engine", () => {
  it("preserves exact accounting invariant: driver + commission + levy === total", () => {
    const breakdown = calculateFareEstimate({
      distanceMeters: 8_400, // 8.4 km
      durationSeconds: 1_500, // 25 min Lagos traffic
      rule: LAGOS_ECONOMY_RULE
    });

    expect(Number.isInteger(breakdown.totalFareKobo)).toBe(true);
    expect(
      breakdown.driverNetKobo + breakdown.platformCommissionKobo + breakdown.stateLevyKobo
    ).toBe(breakdown.totalFareKobo);
    expect(breakdown.stateLevyKobo).toBe(2_000);
  });

  it("enforces minimum fare floor on short trips", () => {
    const shortTrip = calculateFareEstimate({
      distanceMeters: 500,
      durationSeconds: 120,
      rule: LAGOS_ECONOMY_RULE
    });

    expect(shortTrip.totalFareKobo).toBe(LAGOS_ECONOMY_RULE.minFareKobo);
  });

  it("caps surge multiplier safely at 3.0x", () => {
    const capped = calculateFareEstimate({
      distanceMeters: 5_000,
      durationSeconds: 600,
      rule: { ...LAGOS_ECONOMY_RULE, surgeBps: 90_000 }
    });
    const atMax = calculateFareEstimate({
      distanceMeters: 5_000,
      durationSeconds: 600,
      rule: { ...LAGOS_ECONOMY_RULE, surgeBps: 30_000 }
    });

    expect(capped.totalFareKobo).toBe(atMax.totalFareKobo);
  });

  it("validates inDrive bids against minimum zone floor", () => {
    const recommendedKobo = 400_000; // ₦4,000 -> 75% floor = ₦3,000
    expect(validateBidProposal(320_000, recommendedKobo, LAGOS_ECONOMY_RULE).valid).toBe(true);

    const lowball = validateBidProposal(150_000, recommendedKobo, LAGOS_ECONOMY_RULE);
    expect(lowball.valid).toBe(false);
    expect(lowball.minAllowedKobo).toBe(300_000);
  });

  it("computes exact settlement split and NGN formatting", () => {
    const split = computeSettlementSplit(350_000, 1_500, 2_000);
    expect(split.driverNetKobo + split.platformCommissionKobo + split.stateLevyKobo).toBe(350_000);
    expect(formatNgnFromKobo(350_000)).toBe("₦3,500");
  });
});

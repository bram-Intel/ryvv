import { describe, expect, it } from "vitest";
import {
  calculateFareEstimate,
  computeSettlementSplit,
  formatCommissionPercent,
  formatNgnFromKobo,
  resolveEffectiveCommissionBps,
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

  it("resolves standard, active promo, expired promo, and driver loyalty commissions accurately", () => {
    const now = new Date("2026-12-23T12:00:00.000Z");

    // 1. Standard 10% when no promo/loyalty
    const standard = resolveEffectiveCommissionBps({
      categoryStandardBps: 1_000,
      now
    });
    expect(standard).toEqual({
      appliedCommissionBps: 1_000,
      source: "STANDARD",
      label: "Standard category rate"
    });
    expect(formatCommissionPercent(1_000)).toBe("10%");
    expect(formatCommissionPercent(1_880)).toBe("18.8%");

    // 2. Active 8% introductory promo beats 10% standard
    const introPromo = resolveEffectiveCommissionBps({
      categoryStandardBps: 1_000,
      promoCommissionBps: 800,
      promoLabel: "Introductory 8% Rate",
      promoStartsAt: "2026-12-01T00:00:00.000Z",
      promoEndsAt: "2027-01-31T23:59:59.000Z",
      now
    });
    expect(introPromo).toEqual({
      appliedCommissionBps: 800,
      source: "PROMO",
      label: "Introductory 8% Rate"
    });

    // 3. First 30 days 5% promo beats 12% standard
    const launchPromo = resolveEffectiveCommissionBps({
      categoryStandardBps: 1_200,
      promoCommissionBps: 500,
      promoLabel: "First 30 Days 5% Promo",
      promoEndsAt: "2027-01-22T00:00:00.000Z",
      now
    });
    expect(launchPromo.appliedCommissionBps).toBe(500);
    expect(launchPromo.source).toBe("PROMO");

    // 4. Expired promo falls back to standard
    const expiredPromo = resolveEffectiveCommissionBps({
      categoryStandardBps: 1_000,
      promoCommissionBps: 500,
      promoEndsAt: "2026-12-01T00:00:00.000Z",
      now
    });
    expect(expiredPromo.appliedCommissionBps).toBe(1_000);
    expect(expiredPromo.source).toBe("STANDARD");

    // 5. High-performing driver loyalty discount beats both standard & higher promo
    const loyalty = resolveEffectiveCommissionBps({
      categoryStandardBps: 1_200,
      promoCommissionBps: 800,
      promoEndsAt: "2027-02-01T00:00:00.000Z",
      driverLoyaltyBps: 600,
      driverLoyaltyLabel: "Gold Driver Loyalty",
      now
    });
    expect(loyalty).toEqual({
      appliedCommissionBps: 600,
      source: "LOYALTY",
      label: "Gold Driver Loyalty"
    });
  });
});

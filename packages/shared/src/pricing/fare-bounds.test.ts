import { describe, expect, it } from "vitest";
import { ABSOLUTE_MAX_FARE_KOBO, validateBidProposal } from "./fare-calculator.js";

describe("validateBidProposal — min floor & max ceiling guards (B4)", () => {
  const goRule = { minFareKobo: 200_000, minBidRatioBps: 7_500 };

  it("rejects zero, negative, and non-integer bids", () => {
    expect(validateBidProposal(0, 370_000, goRule).valid).toBe(false);
    expect(validateBidProposal(-50_000, 370_000, goRule).valid).toBe(false);
    expect(validateBidProposal(370_000.5, 370_000, goRule).valid).toBe(false);
  });

  it("enforces minimum floor (75% of recommended or minFareKobo)", () => {
    const res = validateBidProposal(250_000, 370_000, goRule);
    expect(res.valid).toBe(false);
    expect(res.minAllowedKobo).toBe(280_000);
    expect(validateBidProposal(280_000, 370_000, goRule).valid).toBe(true);
  });

  it("enforces 2.5x recommended fare ceiling", () => {
    const res = validateBidProposal(1_000_000, 370_000, goRule);
    expect(res.valid).toBe(false);
    expect(res.maxAllowedKobo).toBe(925_000);
    expect(validateBidProposal(925_000, 370_000, goRule).valid).toBe(true);
  });

  it("clamps very long trip ceiling at ABSOLUTE_MAX_FARE_KOBO (₦250,000)", () => {
    const res = validateBidProposal(ABSOLUTE_MAX_FARE_KOBO + 5_000, 15_000_000, goRule);
    expect(res.valid).toBe(false);
    expect(res.maxAllowedKobo).toBe(ABSOLUTE_MAX_FARE_KOBO);
    expect(validateBidProposal(ABSOLUTE_MAX_FARE_KOBO, 15_000_000, goRule).valid).toBe(true);
  });
});

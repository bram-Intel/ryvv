import { describe, expect, it } from "vitest";
import {
  bookingSheetReducer,
  createInitialBookingState,
  selectBookingDerived
} from "./booking-state";
import type { TripEstimateResponse } from "../api/client";

const LEKKI = { name: "Lekki Phase 1 Gate", address: "Admiralty Way, Lekki", lat: 6.4474, lng: 3.4723 };
const VI = { name: "Victoria Island", address: "Adeola Odeku Street, VI", lat: 6.4281, lng: 3.4219 };
const IKEJA = { name: "Ikeja City Mall", address: "Alausa, Ikeja", lat: 6.6143, lng: 3.3581 };

const ESTIMATE_VI: TripEstimateResponse = {
  zone: {
    id: "zone-lagos",
    slug: "lagos",
    name: "Lagos Metropolitan",
    pricingMode: "BIDDING",
    stateLevyKobo: 2_000,
    digitalBookingFeeKobo: 15_000
  },
  route: { distanceMeters: 8_300, durationSeconds: 720, source: "osrm" },
  estimates: [
    {
      categoryId: "cat-comfort",
      code: "COMFORT",
      name: "RYVV Comfort",
      seatCapacity: 4,
      pricingMode: "BIDDING",
      recommendedFareKobo: 525_000,
      minBidFareKobo: 420_000,
      maxBidFareKobo: 1_315_000
    },
    {
      categoryId: "cat-go",
      code: "ECONOMY",
      name: "RYVV Go",
      seatCapacity: 4,
      pricingMode: "BIDDING",
      recommendedFareKobo: 370_000,
      minBidFareKobo: 280_000,
      maxBidFareKobo: 925_000
    },
    {
      categoryId: "cat-exec",
      code: "EXECUTIVE",
      name: "RYVV Executive",
      seatCapacity: 4,
      pricingMode: "BIDDING",
      recommendedFareKobo: 830_000,
      minBidFareKobo: 705_000,
      maxBidFareKobo: 2_075_000
    }
  ]
};

const ESTIMATE_IKEJA: TripEstimateResponse = {
  ...ESTIMATE_VI,
  route: { distanceMeters: 31_000, durationSeconds: 2_220, source: "osrm" },
  estimates: [
    {
      categoryId: "cat-go",
      code: "ECONOMY",
      name: "RYVV Go",
      seatCapacity: 4,
      pricingMode: "BIDDING",
      recommendedFareKobo: 1_065_000,
      minBidFareKobo: 800_000,
      maxBidFareKobo: 2_665_000
    },
    {
      categoryId: "cat-comfort",
      code: "COMFORT",
      name: "RYVV Comfort",
      seatCapacity: 4,
      pricingMode: "BIDDING",
      recommendedFareKobo: 1_495_000,
      minBidFareKobo: 1_195_000,
      maxBidFareKobo: 3_740_000
    },
    {
      categoryId: "cat-exec",
      code: "EXECUTIVE",
      name: "RYVV Executive",
      seatCapacity: 4,
      pricingMode: "BIDDING",
      recommendedFareKobo: 2_330_000,
      minBidFareKobo: 1_980_000,
      maxBidFareKobo: 5_825_000
    }
  ]
};

describe("bookingSheetReducer & selectBookingDerived — Full Edge-Case Matrix", () => {
  it("B1: changing destination while on Comfort updates offer & CTA to Comfort's new fare (never Go's)", () => {
    let state = createInitialBookingState("CASH");
    state = bookingSheetReducer(state, { type: "ESTIMATE_SUCCEEDED", payload: ESTIMATE_VI });
    state = bookingSheetReducer(state, { type: "SELECT_TIER", categoryId: "cat-comfort" });
    expect(state.selectedCategoryId).toBe("cat-comfort");
    expect(state.proposedFareKobo).toBe(525_000);

    // Rider changes destination to Ikeja City Mall
    state = bookingSheetReducer(state, { type: "ESTIMATE_STARTED" });
    expect(selectBookingDerived(state, { pickup: LEKKI, dropoff: IKEJA, locked: false }).canSubmit).toBe(false);

    state = bookingSheetReducer(state, { type: "ESTIMATE_SUCCEEDED", payload: ESTIMATE_IKEJA });
    const derived = selectBookingDerived(state, { pickup: LEKKI, dropoff: IKEJA, locked: false });
    expect(derived.selectedTier?.categoryId).toBe("cat-comfort");
    expect(state.proposedFareKobo).toBe(1_495_000);
    expect(derived.activeBaseFareKobo).toBe(1_495_000);
    expect(derived.ctaLabel).toBe("Find a driver · ₦14,950");
    expect(derived.atBidFloor).toBe(false);
    expect(derived.canSubmit).toBe(true);
  });

  it("B2 & Product Rule: switching tiers discards custom +/- offer, switching back shows suggested fare, re-tapping same tier changes nothing", () => {
    let state = bookingSheetReducer(createInitialBookingState(), {
      type: "ESTIMATE_SUCCEEDED",
      payload: ESTIMATE_VI
    });

    // Customize Go offer (+₦600 -> ₦4,300)
    state = bookingSheetReducer(state, { type: "ADJUST_OFFER", deltaKobo: 20_000 });
    state = bookingSheetReducer(state, { type: "ADJUST_OFFER", deltaKobo: 20_000 });
    state = bookingSheetReducer(state, { type: "ADJUST_OFFER", deltaKobo: 20_000 });
    expect(state.proposedFareKobo).toBe(430_000);

    // Re-tapping already-selected Go changes NOTHING
    const afterRetap = bookingSheetReducer(state, { type: "SELECT_TIER", categoryId: "cat-go" });
    expect(afterRetap).toBe(state);
    expect(afterRetap.proposedFareKobo).toBe(430_000);

    // Switching to Comfort resets to Comfort's suggested fare (₦5,250)
    state = bookingSheetReducer(state, { type: "SELECT_TIER", categoryId: "cat-comfort" });
    expect(state.selectedCategoryId).toBe("cat-comfort");
    expect(state.proposedFareKobo).toBe(525_000);

    // Switching back to Go shows Go's suggested fare (₦3,700), NOT old custom ₦4,300
    state = bookingSheetReducer(state, { type: "SELECT_TIER", categoryId: "cat-go" });
    expect(state.proposedFareKobo).toBe(370_000);
  });

  it("B4: +/- stepper strictly clamps to minBidFareKobo and maxBidFareKobo (never zero/negative or unbounded)", () => {
    let state = bookingSheetReducer(createInitialBookingState(), {
      type: "ESTIMATE_SUCCEEDED",
      payload: ESTIMATE_VI
    });

    // Rapidly tap -₦200 20 times -> clamps cleanly at Go floor ₦2,800
    for (let i = 0; i < 20; i++) {
      state = bookingSheetReducer(state, { type: "ADJUST_OFFER", deltaKobo: -20_000 });
    }
    expect(state.proposedFareKobo).toBe(280_000);
    let derived = selectBookingDerived(state, { pickup: LEKKI, dropoff: VI, locked: false });
    expect(derived.atBidFloor).toBe(true);
    expect(derived.atBidCeiling).toBe(false);

    // Rapidly tap +₦200 50 times -> clamps cleanly at Go ceiling ₦9,250 (2.5x)
    for (let i = 0; i < 50; i++) {
      state = bookingSheetReducer(state, { type: "ADJUST_OFFER", deltaKobo: 20_000 });
    }
    expect(state.proposedFareKobo).toBe(925_000);
    derived = selectBookingDerived(state, { pickup: LEKKI, dropoff: VI, locked: false });
    expect(derived.atBidCeiling).toBe(true);
    expect(derived.atBidFloor).toBe(false);
  });

  it("B5: failed or in-flight estimate blocks booking so stale prices can never be submitted", () => {
    let state = bookingSheetReducer(createInitialBookingState(), {
      type: "ESTIMATE_SUCCEEDED",
      payload: ESTIMATE_VI
    });
    state = bookingSheetReducer(state, { type: "ESTIMATE_STARTED" });
    state = bookingSheetReducer(state, { type: "ESTIMATE_FAILED", error: "Network unavailable" });

    const derived = selectBookingDerived(state, { pickup: LEKKI, dropoff: IKEJA, locked: false });
    expect(derived.canSubmit).toBe(false);
    expect(derived.ctaLabel).toBe("Fare unavailable — retry");
  });

  it("B7: identical or < 200m pickup and dropoff blocks booking with clear error", () => {
    const state = bookingSheetReducer(createInitialBookingState(), {
      type: "ESTIMATE_SUCCEEDED",
      payload: ESTIMATE_VI
    });
    const derived = selectBookingDerived(state, { pickup: LEKKI, dropoff: LEKKI, locked: false });
    expect(derived.sameStopError).toContain("200m");
    expect(derived.canSubmit).toBe(false);
  });

  it("B8: Pay in app (Card) adds ₦150 without mutating offer or stacking across repeated toggles", () => {
    let state = bookingSheetReducer(createInitialBookingState("CASH"), {
      type: "ESTIMATE_SUCCEEDED",
      payload: ESTIMATE_VI
    });

    for (let i = 0; i < 4; i++) {
      state = bookingSheetReducer(state, { type: "SET_PAYMENT_METHOD", paymentMethod: "CARD" });
      let d = selectBookingDerived(state, { pickup: LEKKI, dropoff: VI, locked: false });
      expect(d.activeBaseFareKobo).toBe(370_000);
      expect(d.totalWithFeeKobo).toBe(385_000);
      expect(d.ctaLabel).toBe("Find a driver · ₦3,850");

      state = bookingSheetReducer(state, { type: "SET_PAYMENT_METHOD", paymentMethod: "CASH" });
      d = selectBookingDerived(state, { pickup: LEKKI, dropoff: VI, locked: false });
      expect(d.totalWithFeeKobo).toBe(370_000);
      expect(d.ctaLabel).toBe("Find a driver · ₦3,700");
    }
  });

  it("B9: tier switching, +/- adjustments, and payment toggling are disabled when locked (searching)", () => {
    const state = bookingSheetReducer(createInitialBookingState("CASH"), {
      type: "ESTIMATE_SUCCEEDED",
      payload: ESTIMATE_VI
    });
    expect(bookingSheetReducer(state, { type: "SELECT_TIER", categoryId: "cat-comfort", locked: true })).toBe(state);
    expect(bookingSheetReducer(state, { type: "ADJUST_OFFER", deltaKobo: 20_000, locked: true })).toBe(state);
    expect(bookingSheetReducer(state, { type: "SET_PAYMENT_METHOD", paymentMethod: "CARD", locked: true })).toBe(state);
    expect(selectBookingDerived(state, { pickup: LEKKI, dropoff: VI, locked: true }).canSubmit).toBe(false);
  });
});

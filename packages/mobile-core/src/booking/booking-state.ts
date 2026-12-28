import {
  ABSOLUTE_MAX_FARE_KOBO,
  DEFAULT_MAX_BID_RATIO_BPS,
  formatNgnFromKobo,
  haversineDistanceMeters,
  MIN_TRIP_DISTANCE_METERS
} from "@ryvv/shared";
import type { CategoryFareEstimate, TripEstimateResponse } from "../api/client";
import type { MapStopPoint } from "../ui/RyvvInteractiveMap";

export type BookingPaymentMethod = "CASH" | "CARD";

export interface BookingSheetState {
  estimate: TripEstimateResponse | null;
  estimating: boolean;
  estimateStale: boolean;
  estimateError: string | null;
  selectedCategoryId: string | null;
  proposedFareKobo: number;
  paymentMethod: BookingPaymentMethod;
}

export type BookingSheetAction =
  | { type: "ESTIMATE_STARTED" }
  | { type: "ESTIMATE_SUCCEEDED"; payload: TripEstimateResponse }
  | { type: "ESTIMATE_FAILED"; error: string }
  | { type: "SELECT_TIER"; categoryId: string; locked?: boolean }
  | { type: "ADJUST_OFFER"; deltaKobo: number; locked?: boolean }
  | { type: "SET_PAYMENT_METHOD"; paymentMethod: BookingPaymentMethod; locked?: boolean }
  | { type: "RESET_TO_SELECTED_TIER_SUGGESTED" };

export function computeTierMaxBidKobo(tier: CategoryFareEstimate): number {
  if (typeof tier.maxBidFareKobo === "number" && tier.maxBidFareKobo >= tier.minBidFareKobo) {
    return Math.min(ABSOLUTE_MAX_FARE_KOBO, tier.maxBidFareKobo);
  }
  const roundedRatio = Math.round((tier.recommendedFareKobo * DEFAULT_MAX_BID_RATIO_BPS) / 10_000 / 5_000) * 5_000;
  return Math.min(ABSOLUTE_MAX_FARE_KOBO, Math.max(tier.minBidFareKobo, roundedRatio));
}

export function createInitialBookingState(
  initialPaymentMethod: BookingPaymentMethod = "CASH"
): BookingSheetState {
  return {
    estimate: null,
    estimating: true,
    estimateStale: true,
    estimateError: null,
    selectedCategoryId: null,
    proposedFareKobo: 0,
    paymentMethod: initialPaymentMethod
  };
}

function resolveSelectedTier(
  estimate: TripEstimateResponse | null,
  selectedCategoryId: string | null
): CategoryFareEstimate | undefined {
  if (!estimate || estimate.estimates.length === 0) return undefined;
  return (
    estimate.estimates.find((e) => e.categoryId === selectedCategoryId) ?? estimate.estimates[0]
  );
}

/**
 * Pure deterministic state machine for the Rider Booking Sheet.
 * Guarantees:
 * - Switching tiers discards any +/- adjustment and resets offer to the new tier's suggested fare.
 * - Re-tapping the already selected tier is a strict no-op (keeps custom +/- offer intact).
 * - Changing destination/pickup recalculates all tiers and resets offer to the ACTIVE tier's new suggested fare.
 * - +/- adjustments are strictly clamped within [minBidFareKobo, maxBidFareKobo] and never <= 0.
 * - Toggling CASH <-> CARD never mutates proposedFareKobo or stacks fees.
 * - All mutations are blocked when locked (driver search / active trip in progress).
 */
export function bookingSheetReducer(
  state: BookingSheetState,
  action: BookingSheetAction
): BookingSheetState {
  switch (action.type) {
    case "ESTIMATE_STARTED":
      return {
        ...state,
        estimating: true,
        estimateStale: true,
        estimateError: null
      };

    case "ESTIMATE_SUCCEEDED": {
      const sorted = [...action.payload.estimates].sort(
        (a, b) => a.recommendedFareKobo - b.recommendedFareKobo
      );
      const normalizedEstimate: TripEstimateResponse = {
        ...action.payload,
        estimates: sorted
      };
      const matched =
        sorted.find((c) => c.categoryId === state.selectedCategoryId) ?? sorted[0];

      return {
        ...state,
        estimate: normalizedEstimate,
        estimating: false,
        estimateStale: false,
        estimateError: null,
        selectedCategoryId: matched?.categoryId ?? null,
        proposedFareKobo: matched?.recommendedFareKobo ?? 0
      };
    }

    case "ESTIMATE_FAILED":
      return {
        ...state,
        estimating: false,
        estimateStale: true,
        estimateError: action.error
      };

    case "SELECT_TIER": {
      if (action.locked || state.estimating || state.estimateStale) return state;
      const current = resolveSelectedTier(state.estimate, state.selectedCategoryId);
      // Product rule: re-tapping the already-selected tier changes nothing
      if (current && current.categoryId === action.categoryId) {
        return state;
      }
      const nextTier = state.estimate?.estimates.find((c) => c.categoryId === action.categoryId);
      if (!nextTier) return state;

      // Product rule: switching tiers discards any +/- adjustment and resets to new tier's suggested fare
      return {
        ...state,
        selectedCategoryId: nextTier.categoryId,
        proposedFareKobo: nextTier.recommendedFareKobo
      };
    }

    case "ADJUST_OFFER": {
      if (action.locked || state.estimating || state.estimateStale) return state;
      const activeTier = resolveSelectedTier(state.estimate, state.selectedCategoryId);
      if (!activeTier || activeTier.pricingMode !== "BIDDING") return state;

      const minKobo = Math.max(100, activeTier.minBidFareKobo);
      const maxKobo = computeTierMaxBidKobo(activeTier);
      const current = state.proposedFareKobo > 0 ? state.proposedFareKobo : activeTier.recommendedFareKobo;
      const next = Math.min(maxKobo, Math.max(minKobo, current + action.deltaKobo));

      if (next === state.proposedFareKobo) return state;
      return {
        ...state,
        proposedFareKobo: next
      };
    }

    case "SET_PAYMENT_METHOD": {
      if (action.locked) return state;
      if (state.paymentMethod === action.paymentMethod) return state;
      return {
        ...state,
        paymentMethod: action.paymentMethod
      };
    }

    case "RESET_TO_SELECTED_TIER_SUGGESTED": {
      const activeTier = resolveSelectedTier(state.estimate, state.selectedCategoryId);
      if (!activeTier) return state;
      return {
        ...state,
        proposedFareKobo: activeTier.recommendedFareKobo
      };
    }

    default:
      return state;
  }
}

export interface BookingSheetDerived {
  selectedTier: CategoryFareEstimate | undefined;
  isBidding: boolean;
  digitalBookingFeeKobo: number;
  minBidKobo: number;
  maxBidKobo: number;
  activeBaseFareKobo: number;
  totalWithFeeKobo: number;
  atBidFloor: boolean;
  atBidCeiling: boolean;
  sameStopError: string | null;
  canSubmit: boolean;
  ctaLabel: string;
}

export function selectBookingDerived(
  state: BookingSheetState,
  opts: {
    pickup: MapStopPoint;
    dropoff: MapStopPoint;
    locked: boolean;
  }
): BookingSheetDerived {
  const selectedTier = resolveSelectedTier(state.estimate, state.selectedCategoryId);
  const isBidding = selectedTier?.pricingMode === "BIDDING";
  const digitalBookingFeeKobo = state.estimate?.zone.digitalBookingFeeKobo ?? 15_000;
  const minBidKobo = selectedTier ? Math.max(100, selectedTier.minBidFareKobo) : 0;
  const maxBidKobo = selectedTier ? computeTierMaxBidKobo(selectedTier) : 0;

  const activeBaseFareKobo = selectedTier
    ? isBidding
      ? Math.min(maxBidKobo, Math.max(minBidKobo, state.proposedFareKobo || selectedTier.recommendedFareKobo))
      : selectedTier.recommendedFareKobo
    : 0;

  const totalWithFeeKobo =
    state.paymentMethod === "CARD" ? activeBaseFareKobo + digitalBookingFeeKobo : activeBaseFareKobo;

  const straightDistanceM = haversineDistanceMeters(
    { lat: opts.pickup.lat, lng: opts.pickup.lng },
    { lat: opts.dropoff.lat, lng: opts.dropoff.lng }
  );
  const sameStopError =
    straightDistanceM < MIN_TRIP_DISTANCE_METERS
      ? "Pickup and destination are too close. Choose a destination at least 200m away."
      : null;

  const atBidFloor = !selectedTier || activeBaseFareKobo <= minBidKobo;
  const atBidCeiling = !selectedTier || activeBaseFareKobo >= maxBidKobo;

  const canSubmit = Boolean(
    !opts.locked &&
      !state.estimating &&
      !state.estimateStale &&
      !state.estimateError &&
      !sameStopError &&
      selectedTier &&
      activeBaseFareKobo >= minBidKobo &&
      activeBaseFareKobo <= maxBidKobo
  );

  let ctaLabel = "Calculating route...";
  if (sameStopError) {
    ctaLabel = "Choose a different destination";
  } else if (state.estimating) {
    ctaLabel = "Updating fares...";
  } else if (state.estimateError || state.estimateStale || !selectedTier) {
    ctaLabel = "Fare unavailable — retry";
  } else if (isBidding) {
    ctaLabel = `Find a driver · ${formatNgnFromKobo(totalWithFeeKobo)}`;
  } else {
    ctaLabel = `Book ${selectedTier.name} · ${formatNgnFromKobo(totalWithFeeKobo)}`;
  }

  return {
    selectedTier,
    isBidding,
    digitalBookingFeeKobo,
    minBidKobo,
    maxBidKobo,
    activeBaseFareKobo,
    totalWithFeeKobo,
    atBidFloor,
    atBidCeiling,
    sameStopError,
    canSubmit,
    ctaLabel
  };
}

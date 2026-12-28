/**
 * RYVV Dual-Mode Fare Engine — strictly integer minor units (kobo: 100 kobo = ₦1.00).
 * Eliminates floating-point rounding drift in ledger settlements and tax levies.
 */

export interface ZonePricingRule {
  /** Base flag-fall fare in kobo (e.g., ₦1,000 = 100_000) */
  baseFareKobo: number;
  /** Per-kilometer charge in kobo */
  perKmKobo: number;
  /** Per-minute charge in kobo (critical for Lagos traffic) */
  perMinuteKobo: number;
  /** Minimum allowable fare in kobo */
  minFareKobo: number;
  /** Platform commission in basis points (e.g., 1500 = 15.00%) */
  commissionBps: number;
  /** State/regulatory flat trip levy in kobo (e.g., Lagos ₦20 = 2_000) */
  stateLevyKobo: number;
  /** Surge multiplier in basis points (10000 = 1.0x, 15000 = 1.5x) */
  surgeBps?: number;
  /** Minimum allowed rider bid as basis points of recommended fare (e.g., 7500 = 75%) */
  minBidRatioBps?: number;
  /** Rounding increment in kobo (default ₦50 = 5_000 kobo for clean Nigerian fares) */
  roundingStepKobo?: number;
}

export interface FareEstimateInput {
  distanceMeters: number;
  durationSeconds: number;
  rule: ZonePricingRule;
}

export interface FareBreakdown {
  baseFareKobo: number;
  distanceFareKobo: number;
  timeFareKobo: number;
  surgeDeltaKobo: number;
  stateLevyKobo: number;
  totalFareKobo: number;
  platformCommissionKobo: number;
  driverNetKobo: number;
}

export interface BidValidationResult {
  valid: boolean;
  minAllowedKobo: number;
  maxAllowedKobo: number;
  recommendedKobo: number;
  reason?: string;
}

export type CommissionRateSource = "STANDARD" | "PROMO" | "LOYALTY";

export interface EffectiveCommissionInput {
  categoryStandardBps: number;
  promoCommissionBps?: number | null;
  promoLabel?: string | null;
  promoStartsAt?: Date | string | null;
  promoEndsAt?: Date | string | null;
  driverLoyaltyBps?: number | null;
  driverLoyaltyLabel?: string | null;
  now?: Date;
}

export interface EffectiveCommissionResult {
  appliedCommissionBps: number;
  source: CommissionRateSource;
  label: string;
}

const BPS_DENOMINATOR = 10_000;
const MAX_COMMISSION_BPS = 5_000; // Hard safety ceiling: 50%
const MAX_SURGE_BPS = 30_000; // Hard safety cap: 3.0x surge max
const DEFAULT_MIN_BID_RATIO_BPS = 7_500; // 75% of recommended fare
export const DEFAULT_MAX_BID_RATIO_BPS = 25_000; // 2.5x recommended fare
export const ABSOLUTE_MAX_FARE_KOBO = 25_000_000; // ₦250,000 hard upper ceiling
export const MIN_TRIP_DISTANCE_METERS = 200; // Minimum 200m between pickup and dropoff
export const MAX_INTRA_CITY_DISTANCE_METERS = 120_000; // 120km max single intra-city ride
const DEFAULT_ROUNDING_STEP_KOBO = 5_000; // ₦50 increments

function clampCommissionBps(bps: number): number {
  return Math.min(MAX_COMMISSION_BPS, Math.max(0, Math.round(bps)));
}

function toTimestampMs(value?: Date | string | null): number | null {
  if (!value) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Resolves the effective driver commission rate for a ride.
 * Always picks the lowest active eligible rate among category standard,
 * active time-bound promo/introductory rate, and high-performing driver loyalty rate.
 */
export function resolveEffectiveCommissionBps(
  input: EffectiveCommissionInput
): EffectiveCommissionResult {
  let best: EffectiveCommissionResult = {
    appliedCommissionBps: clampCommissionBps(input.categoryStandardBps),
    source: "STANDARD",
    label: "Standard category rate"
  };

  const nowMs = (input.now ?? new Date()).getTime();
  if (input.promoCommissionBps !== null && input.promoCommissionBps !== undefined) {
    const startsMs = toTimestampMs(input.promoStartsAt);
    const endsMs = toTimestampMs(input.promoEndsAt);
    const afterStart = startsMs === null || nowMs >= startsMs;
    const beforeEnd = endsMs === null || nowMs <= endsMs;

    if (afterStart && beforeEnd) {
      const promoBps = clampCommissionBps(input.promoCommissionBps);
      if (promoBps < best.appliedCommissionBps) {
        best = {
          appliedCommissionBps: promoBps,
          source: "PROMO",
          label: input.promoLabel?.trim() || "Promotional commission"
        };
      }
    }
  }

  if (input.driverLoyaltyBps !== null && input.driverLoyaltyBps !== undefined) {
    const loyaltyBps = clampCommissionBps(input.driverLoyaltyBps);
    if (loyaltyBps < best.appliedCommissionBps) {
      best = {
        appliedCommissionBps: loyaltyBps,
        source: "LOYALTY",
        label: input.driverLoyaltyLabel?.trim() || "High-performing driver loyalty"
      };
    }
  }

  return best;
}

export function formatCommissionPercent(bps: number): string {
  const pct = bps / 100;
  return `${Number.isInteger(pct) ? pct.toString() : pct.toFixed(2).replace(/0+$/, "")}%`;
}

function roundToStep(amountKobo: number, stepKobo: number): number {
  if (stepKobo <= 1) return Math.round(amountKobo);
  return Math.round(amountKobo / stepKobo) * stepKobo;
}

/**
 * Computes an exact integer-kobo settlement split for any agreed trip total.
 * Invariant: driverNetKobo + platformCommissionKobo + stateLevyKobo === totalFareKobo.
 */
export function computeSettlementSplit(
  totalFareKobo: number,
  commissionBps: number,
  stateLevyKobo: number
): { platformCommissionKobo: number; stateLevyKobo: number; driverNetKobo: number } {
  const safeTotal = Math.max(0, Math.round(totalFareKobo));
  const safeLevy = Math.min(safeTotal, Math.max(0, Math.round(stateLevyKobo)));
  const commissionable = safeTotal - safeLevy;
  const platformCommissionKobo = Math.round((commissionable * commissionBps) / BPS_DENOMINATOR);
  const driverNetKobo = safeTotal - safeLevy - platformCommissionKobo;

  return {
    platformCommissionKobo,
    stateLevyKobo: safeLevy,
    driverNetKobo
  };
}

/**
 * Calculates FIXED / recommended fare for Lagos, Abuja, or any configured service zone.
 */
export function calculateFareEstimate(input: FareEstimateInput): FareBreakdown {
  const { distanceMeters, durationSeconds, rule } = input;
  const safeDistanceMeters = Math.max(0, distanceMeters);
  const safeDurationSeconds = Math.max(0, durationSeconds);

  const distanceFareKobo = Math.round((safeDistanceMeters * rule.perKmKobo) / 1_000);
  const timeFareKobo = Math.round((safeDurationSeconds * rule.perMinuteKobo) / 60);
  const preSurgeSubtotal = rule.baseFareKobo + distanceFareKobo + timeFareKobo;

  const clampedSurgeBps = Math.min(
    MAX_SURGE_BPS,
    Math.max(BPS_DENOMINATOR, rule.surgeBps ?? BPS_DENOMINATOR)
  );
  const surgedSubtotal = Math.round((preSurgeSubtotal * clampedSurgeBps) / BPS_DENOMINATOR);
  const surgeDeltaKobo = surgedSubtotal - preSurgeSubtotal;

  const step = rule.roundingStepKobo ?? DEFAULT_ROUNDING_STEP_KOBO;
  const rawTotalWithLevy = surgedSubtotal + rule.stateLevyKobo;
  const roundedTotal = roundToStep(rawTotalWithLevy, step);
  const totalFareKobo = Math.max(rule.minFareKobo, roundedTotal);

  const split = computeSettlementSplit(totalFareKobo, rule.commissionBps, rule.stateLevyKobo);

  return {
    baseFareKobo: rule.baseFareKobo,
    distanceFareKobo,
    timeFareKobo,
    surgeDeltaKobo,
    stateLevyKobo: split.stateLevyKobo,
    totalFareKobo,
    platformCommissionKobo: split.platformCommissionKobo,
    driverNetKobo: split.driverNetKobo
  };
}

/**
 * Validates an inDrive-style rider bid or driver counter-offer against zone floor & ceiling rules.
 * Ceiling = min(₦250,000, max(minAllowedKobo, roundToStep(2.5x recommended))).
 */
export function validateBidProposal(
  proposedKobo: number,
  recommendedKobo: number,
  rule: Pick<ZonePricingRule, "minFareKobo" | "minBidRatioBps" | "roundingStepKobo">
): BidValidationResult {
  const ratioBps = rule.minBidRatioBps ?? DEFAULT_MIN_BID_RATIO_BPS;
  const step = rule.roundingStepKobo ?? DEFAULT_ROUNDING_STEP_KOBO;
  const ratioFloor = roundToStep((recommendedKobo * ratioBps) / BPS_DENOMINATOR, step);
  const minAllowedKobo = Math.max(rule.minFareKobo, ratioFloor);
  const ratioCeiling = roundToStep((recommendedKobo * DEFAULT_MAX_BID_RATIO_BPS) / BPS_DENOMINATOR, step);
  const maxAllowedKobo = Math.min(ABSOLUTE_MAX_FARE_KOBO, Math.max(minAllowedKobo, ratioCeiling));

  if (!Number.isInteger(proposedKobo) || proposedKobo <= 0) {
    return {
      valid: false,
      minAllowedKobo,
      maxAllowedKobo,
      recommendedKobo,
      reason: "Proposed fare must be a positive integer amount in kobo."
    };
  }

  if (proposedKobo < minAllowedKobo) {
    return {
      valid: false,
      minAllowedKobo,
      maxAllowedKobo,
      recommendedKobo,
      reason: `Offer is below minimum allowed fare (${formatNgnFromKobo(minAllowedKobo)}).`
    };
  }

  if (proposedKobo > maxAllowedKobo) {
    return {
      valid: false,
      minAllowedKobo,
      maxAllowedKobo,
      recommendedKobo,
      reason: `Offer exceeds maximum allowed fare (${formatNgnFromKobo(maxAllowedKobo)}).`
    };
  }

  return { valid: true, minAllowedKobo, maxAllowedKobo, recommendedKobo };
}

export function formatNgnFromKobo(kobo: number): string {
  const naira = kobo / 100;
  return `₦${naira.toLocaleString("en-NG", {
    minimumFractionDigits: naira % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  })}`;
}

import type { ResolvedTripPricingMode } from "../constants/enums.js";

export const TRIP_STATUSES = [
  "REQUESTED",
  "BIDDING_OPEN",
  "DISPATCHING",
  "ACCEPTED",
  "DRIVER_ARRIVED",
  "IN_PROGRESS",
  "REDISPATCHING",
  "COMPLETED",
  "DISPUTED",
  "CANCELLED_BY_RIDER",
  "CANCELLED_BY_DRIVER",
  "EXPIRED",
  "NO_DRIVER_FOUND"
] as const;

export type TripStatus = (typeof TRIP_STATUSES)[number];

/**
 * Authoritative transition graph for the RYVV Trip Finite State Machine.
 * All state changes must pass through this transition table on the backend.
 */
export const ALLOWED_TRIP_TRANSITIONS: Readonly<Record<TripStatus, readonly TripStatus[]>> = {
  REQUESTED: ["BIDDING_OPEN", "DISPATCHING", "CANCELLED_BY_RIDER", "EXPIRED"],
  BIDDING_OPEN: ["ACCEPTED", "CANCELLED_BY_RIDER", "EXPIRED"],
  DISPATCHING: ["ACCEPTED", "NO_DRIVER_FOUND", "CANCELLED_BY_RIDER", "EXPIRED"],
  ACCEPTED: [
    "DRIVER_ARRIVED",
    "REDISPATCHING",
    "CANCELLED_BY_RIDER",
    "CANCELLED_BY_DRIVER"
  ],
  REDISPATCHING: [
    "DISPATCHING",
    "BIDDING_OPEN",
    "NO_DRIVER_FOUND",
    "CANCELLED_BY_RIDER",
    "EXPIRED"
  ],
  DRIVER_ARRIVED: [
    "IN_PROGRESS",
    "CANCELLED_BY_RIDER",
    "CANCELLED_BY_DRIVER"
  ],
  IN_PROGRESS: ["COMPLETED", "DISPUTED"],
  DISPUTED: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED_BY_RIDER: [],
  CANCELLED_BY_DRIVER: [],
  EXPIRED: [],
  NO_DRIVER_FOUND: []
};

const TRANSITION_LOOKUP: ReadonlyMap<TripStatus, ReadonlySet<TripStatus>> = new Map(
  (Object.entries(ALLOWED_TRIP_TRANSITIONS) as [TripStatus, readonly TripStatus[]][]).map(
    ([state, targets]) => [state, new Set(targets)]
  )
);

export const TERMINAL_TRIP_STATES: ReadonlySet<TripStatus> = new Set([
  "COMPLETED",
  "CANCELLED_BY_RIDER",
  "CANCELLED_BY_DRIVER",
  "EXPIRED",
  "NO_DRIVER_FOUND"
]);

export const ACTIVE_TRIP_STATES: ReadonlySet<TripStatus> = new Set(
  TRIP_STATUSES.filter((status) => !TERMINAL_TRIP_STATES.has(status))
);

export class InvalidTripTransitionError extends Error {
  public readonly code = "INVALID_TRIP_TRANSITION";
  constructor(
    public readonly from: TripStatus,
    public readonly to: TripStatus
  ) {
    super(`Invalid trip state transition: ${from} -> ${to}`);
    this.name = "InvalidTripTransitionError";
  }
}

/** O(1) transition check against precomputed adjacency sets. */
export function canTransitionTrip(from: TripStatus, to: TripStatus): boolean {
  return TRANSITION_LOOKUP.get(from)?.has(to) ?? false;
}

/** Asserts valid FSM transition or throws InvalidTripTransitionError. */
export function assertTripTransition(from: TripStatus, to: TripStatus): void {
  if (!canTransitionTrip(from, to)) {
    throw new InvalidTripTransitionError(from, to);
  }
}

export function isTerminalTripState(status: TripStatus): boolean {
  return TERMINAL_TRIP_STATES.has(status);
}

export function getInitialMatchingStatus(mode: ResolvedTripPricingMode): TripStatus {
  return mode === "BIDDING" ? "BIDDING_OPEN" : "DISPATCHING";
}

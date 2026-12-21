import { describe, expect, it } from "vitest";
import {
  InvalidTripTransitionError,
  assertTripTransition,
  canTransitionTrip,
  getInitialMatchingStatus,
  isTerminalTripState
} from "./trip-fsm.js";

describe("Trip Finite State Machine", () => {
  it("resolves initial matching state by pricing mode", () => {
    expect(getInitialMatchingStatus("BIDDING")).toBe("BIDDING_OPEN");
    expect(getInitialMatchingStatus("FIXED")).toBe("DISPATCHING");
  });

  it("allows valid FIXED and BIDDING lifecycles", () => {
    expect(canTransitionTrip("REQUESTED", "BIDDING_OPEN")).toBe(true);
    expect(canTransitionTrip("BIDDING_OPEN", "ACCEPTED")).toBe(true);
    expect(canTransitionTrip("ACCEPTED", "DRIVER_ARRIVED")).toBe(true);
    expect(canTransitionTrip("DRIVER_ARRIVED", "IN_PROGRESS")).toBe(true);
    expect(canTransitionTrip("IN_PROGRESS", "COMPLETED")).toBe(true);
  });

  it("supports driver-cancel auto-redispatch path", () => {
    expect(canTransitionTrip("ACCEPTED", "REDISPATCHING")).toBe(true);
    expect(canTransitionTrip("REDISPATCHING", "DISPATCHING")).toBe(true);
    expect(canTransitionTrip("REDISPATCHING", "BIDDING_OPEN")).toBe(true);
  });

  it("blocks illegal jumps and transitions out of terminal states", () => {
    expect(canTransitionTrip("REQUESTED", "COMPLETED")).toBe(false);
    expect(canTransitionTrip("COMPLETED", "IN_PROGRESS")).toBe(false);
    expect(canTransitionTrip("CANCELLED_BY_RIDER", "ACCEPTED")).toBe(false);

    expect(() => assertTripTransition("REQUESTED", "COMPLETED")).toThrow(
      InvalidTripTransitionError
    );
  });

  it("identifies terminal states accurately", () => {
    expect(isTerminalTripState("COMPLETED")).toBe(true);
    expect(isTerminalTripState("NO_DRIVER_FOUND")).toBe(true);
    expect(isTerminalTripState("IN_PROGRESS")).toBe(false);
    expect(isTerminalTripState("DISPUTED")).toBe(false);
  });
});

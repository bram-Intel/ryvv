import { describe, expect, it } from "vitest";
import * as schema from "./schema/index.js";

describe("@ryvv/db schema exports", () => {
  it("exports all core mobility, KYC, dual-pricing, ledger, and audit tables", () => {
    expect(schema.users).toBeDefined();
    expect(schema.otpChallenges).toBeDefined();
    expect(schema.refreshSessions).toBeDefined();
    expect(schema.serviceZones).toBeDefined();
    expect(schema.vehicleCategories).toBeDefined();
    expect(schema.cachedPlaces).toBeDefined();
    expect(schema.driverProfiles).toBeDefined();
    expect(schema.vehicles).toBeDefined();
    expect(schema.driverDocuments).toBeDefined();
    expect(schema.trips).toBeDefined();
    expect(schema.tripOffers).toBeDefined();
    expect(schema.tripEvents).toBeDefined();
    expect(schema.ledgerAccounts).toBeDefined();
    expect(schema.ledgerEntries).toBeDefined();
    expect(schema.auditLogs).toBeDefined();
    expect(schema.incidents).toBeDefined();
  });
});

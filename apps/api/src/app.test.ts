import { afterAll, describe, expect, it } from "vitest";
import { buildApp } from "./app.js";

describe("RYVV API Bootstrap (Unit)", () => {
  const app = buildApp({ envOverrides: { NODE_ENV: "test" }, connectInfra: false });

  afterAll(async () => {
    await app.close();
  });

  it("GET /health returns service liveness status", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ status: string; service: string }>();
    expect(body.status).toBe("ok");
    expect(body.service).toBe("ryvv-api");
  });

  it("GET /v1/meta exposes dual pricing modes and future service boundaries", async () => {
    const res = await app.inject({ method: "GET", url: "/v1/meta" });
    expect(res.statusCode).toBe(200);
    const body = res.json<{
      supportedServices: string[];
      supportedPricingModes: string[];
    }>();
    expect(body.supportedServices).toEqual(["RIDE", "DELIVERY", "FLIGHTS", "LOGISTICS"]);
    expect(body.supportedPricingModes).toContain("FIXED");
    expect(body.supportedPricingModes).toContain("BIDDING");
  });
});

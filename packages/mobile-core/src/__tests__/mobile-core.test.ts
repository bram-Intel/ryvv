import { describe, expect, it, vi } from "vitest";
import { createIdempotencyKey, getCityLandmarks } from "../geo/landmarks";
import { RyvvApiError, RyvvMobileApiClient, type MobileSession } from "../api/client";

vi.mock("react-native", () => ({
  Platform: { OS: "ios" }
}));

vi.mock("expo-constants", () => ({
  default: { expoConfig: { hostUri: "10.173.28.82:8081" } }
}));

describe("@ryvv/mobile-core", () => {
  it("generates RFC 4122 UUID v4 idempotency keys", () => {
    const k1 = createIdempotencyKey();
    const k2 = createIdempotencyKey();
    expect(k1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(k1).not.toBe(k2);
  });

  it("provides instant Lagos and Abuja launch landmarks", () => {
    const lagos = getCityLandmarks("lagos");
    const abuja = getCityLandmarks("abuja");
    expect(lagos.length).toBeGreaterThanOrEqual(5);
    expect(abuja.length).toBeGreaterThanOrEqual(4);
    expect(lagos.some((l) => l.name.includes("Lekki"))).toBe(true);
    expect(abuja.some((l) => l.name.includes("Wuse"))).toBe(true);
  });

  it("deduplicates concurrent 401 token refreshes via single-flight mutex", async () => {
    let session: MobileSession | null = {
      accessToken: "expired-access",
      refreshToken: "refresh-v1",
      expiresInSeconds: 900,
      user: {
        id: "user-1",
        role: "RIDER",
        phoneE164: "+2348090000001",
        email: null,
        fullName: "Test Rider",
        phoneVerified: true,
        emailVerified: false
      }
    };

    let refreshCallCount = 0;

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/v1/auth/token/refresh")) {
        refreshCallCount++;
        await new Promise((r) => setTimeout(r, 20));
        return new Response(
          JSON.stringify({
            accessToken: "fresh-access-v2",
            refreshToken: "refresh-v2",
            expiresInSeconds: 900
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      const authHeader = (init?.headers as Record<string, string>)?.Authorization;
      if (authHeader === "Bearer expired-access") {
        return new Response(
          JSON.stringify({ error: { code: "TOKEN_EXPIRED", message: "Expired" } }),
          { status: 401, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify({ ok: true, token: authHeader }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }) as unknown as typeof fetch;

    const client = new RyvvMobileApiClient({
      baseUrl: "http://127.0.0.1:4000",
      fetchImpl: mockFetch,
      getSession: () => session,
      onSessionRotated: (next) => {
        session = next;
      },
      onSessionRevoked: () => {
        session = null;
      }
    });

    // Fire 4 authenticated requests simultaneously against an expired access token
    const results = await Promise.all([
      client.request<{ ok: boolean; token: string }>("/v1/auth/me"),
      client.request<{ ok: boolean; token: string }>("/v1/trips/active"),
      client.request<{ ok: boolean; token: string }>("/v1/finance/me"),
      client.request<{ ok: boolean; token: string }>("/v1/auth/me")
    ]);

    expect(refreshCallCount).toBe(1);
    expect(session?.refreshToken).toBe("refresh-v2");
    for (const res of results) {
      expect(res.ok).toBe(true);
      expect(res.token).toBe("Bearer fresh-access-v2");
    }
  });

  it("throws structured RyvvApiError on HTTP 4xx/5xx responses", async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          error: { code: "BID_BELOW_FLOOR", message: "Proposed fare is below minimum bid floor." }
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const client = new RyvvMobileApiClient({
      baseUrl: "http://127.0.0.1:4000",
      fetchImpl: mockFetch,
      getSession: () => null,
      onSessionRotated: () => undefined,
      onSessionRevoked: () => undefined
    });

    await expect(client.request("/v1/trips", { method: "POST", auth: false })).rejects.toThrow(
      RyvvApiError
    );
  });

  it("coalesces concurrent identical GET calls into a single upstream request (O(1) single-flight)", async () => {
    let calls = 0;
    const mockFetch = vi.fn(async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 25));
      return new Response(JSON.stringify({ activeTrip: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }) as unknown as typeof fetch;

    const client = new RyvvMobileApiClient({
      baseUrl: "http://127.0.0.1:4000",
      fetchImpl: mockFetch,
      getSession: () => null,
      onSessionRotated: () => undefined,
      onSessionRevoked: () => undefined
    });

    const res = await Promise.all([
      client.getActiveTrip(),
      client.getActiveTrip(),
      client.getActiveTrip(),
      client.getActiveTrip(),
      client.getActiveTrip()
    ]);

    expect(calls).toBe(1);
    expect(res).toHaveLength(5);
    expect(res.every((r) => r.activeTrip === null)).toBe(true);
  });

  it("automatically retries transient 502/504 errors on idempotent trip transitions", async () => {
    let attempts = 0;
    const mockFetch = vi.fn(async () => {
      attempts++;
      if (attempts === 1) {
        return new Response("Bad Gateway", { status: 502 });
      }
      return new Response(JSON.stringify({ trip: { id: "trip-1", status: "COMPLETED" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }) as unknown as typeof fetch;

    const client = new RyvvMobileApiClient({
      baseUrl: "http://127.0.0.1:4000",
      fetchImpl: mockFetch,
      getSession: () => null,
      onSessionRotated: () => undefined,
      onSessionRevoked: () => undefined
    });

    const res = await client.completeTrip("11111111-1111-4111-8111-111111111111");
    expect(attempts).toBe(2);
    expect(res.trip.status).toBe("COMPLETED");
  });
});

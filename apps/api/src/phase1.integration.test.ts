import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditLogs, createDbConnection, desc, eq, runMigrations, seedDatabase } from "@ryvv/db";
import { buildApp } from "./app.js";
import { GoogleOAuthError } from "./modules/identity/google-oauth.js";

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgresql://ryvv:ryvv_dev_password@localhost:5432/ryvv_dev";
const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

describe("Phase 1 Live Integration (PostGIS + Redis + Multi-Channel OTP + Zones + RBAC)", () => {
  const app = buildApp({
    envOverrides: {
      NODE_ENV: "test",
      DATABASE_URL,
      REDIS_URL,
      OTP_DEV_BYPASS: true
    },
    connectInfra: true
  });

  beforeAll(async () => {
    await runMigrations(DATABASE_URL);
    await seedDatabase(DATABASE_URL);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("GET /health confirms live PostgreSQL + Redis connectivity", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ status: string; checks: { postgres: string; redis: string } }>();
    expect(body.status).toBe("ok");
    expect(body.checks.postgres).toBe("ok");
    expect(body.checks.redis).toBe("ok");
  });

  it("resolves Lekki (Lagos), Wuse II (Abuja), and rejects out-of-coverage via PostGIS ST_Contains", async () => {
    const lagosRes = await app.inject({
      method: "GET",
      url: "/v1/zones/resolve?lat=6.4474&lng=3.4723"
    });
    expect(lagosRes.statusCode).toBe(200);
    const lagos = lagosRes.json<{
      supported: boolean;
      zone: { slug: string; stateLevyKobo: number; requiredKycDocs: string[] };
      categories: unknown[];
    }>();
    expect(lagos.supported).toBe(true);
    expect(lagos.zone.slug).toBe("lagos");
    expect(lagos.zone.stateLevyKobo).toBe(2000);
    expect(lagos.zone.requiredKycDocs).toContain("LASDRI");
    expect(lagos.categories.length).toBeGreaterThanOrEqual(3);

    const abujaRes = await app.inject({
      method: "GET",
      url: "/v1/zones/resolve?lat=9.0765&lng=7.4796"
    });
    // Abuja is preserved in DB with is_active = false for Lagos-first commercial launch
    expect(abujaRes.statusCode).toBe(404);
    expect(abujaRes.json<{ error: { code: string } }>().error.code).toBe("OUTSIDE_SERVICE_AREA");

    const londonRes = await app.inject({
      method: "GET",
      url: "/v1/zones/resolve?lat=51.5074&lng=-0.1278"
    });
    expect(londonRes.statusCode).toBe(404);
  });

  it("searches Lagos & Abuja landmarks locally via pg_trgm cache before touching Google Places", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/v1/zones/places/search?q=Lekki"
    });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ source: string; places: Array<{ name: string }> }>();
    expect(body.source).toBe("ryvv_local_cache");
    expect(body.places.some((p) => p.name.includes("Lekki"))).toBe(true);
  });

  it("completes WhatsApp OTP auth, refresh token rotation, and revokes family on replay attack", async () => {
    const testPhone = `0809${Math.floor(1_000_000 + Math.random() * 8_999_999)}`;

    const otpReq = await app.inject({
      method: "POST",
      url: "/v1/auth/otp/request",
      payload: { channel: "WHATSAPP", phone: testPhone }
    });
    expect(otpReq.statusCode).toBe(200);
    const { devOtpCode } = otpReq.json<{ devOtpCode: string }>();
    expect(devOtpCode).toMatch(/^\d{6}$/);

    const verifyRes = await app.inject({
      method: "POST",
      url: "/v1/auth/otp/verify",
      payload: {
        channel: "WHATSAPP",
        phone: testPhone,
        code: devOtpCode,
        fullName: "Chidi Lagos Rider",
        intendedRole: "RIDER"
      }
    });
    expect(verifyRes.statusCode).toBe(200);
    const { accessToken, refreshToken: token1, user } = verifyRes.json<{
      accessToken: string;
      refreshToken: string;
      user: { role: string; phoneVerified: boolean };
    }>();
    expect(user.role).toBe("RIDER");
    expect(user.phoneVerified).toBe(true);

    // Authenticated /me succeeds
    const meRes = await app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { authorization: `Bearer ${accessToken}` }
    });
    expect(meRes.statusCode).toBe(200);

    // Rotate token1 -> token2
    const refresh1 = await app.inject({
      method: "POST",
      url: "/v1/auth/token/refresh",
      payload: { refreshToken: token1 }
    });
    expect(refresh1.statusCode).toBe(200);
    const { refreshToken: token2 } = refresh1.json<{ refreshToken: string }>();
    expect(token2).not.toBe(token1);

    // Replay attack with stolen token1 -> 401 TOKEN_REUSE_DETECTED & revokes token2 too!
    const replay = await app.inject({
      method: "POST",
      url: "/v1/auth/token/refresh",
      payload: { refreshToken: token1 }
    });
    expect(replay.statusCode).toBe(401);
    expect(replay.json<{ error: { code: string } }>().error.code).toBe("TOKEN_REUSE_DETECTED");

    const token2AfterRevoke = await app.inject({
      method: "POST",
      url: "/v1/auth/token/refresh",
      payload: { refreshToken: token2 }
    });
    expect(token2AfterRevoke.statusCode).toBe(401);
  });

  it("enforces RBAC on live pricing-mode toggle (Rider blocked, Admin succeeds + writes audit log)", async () => {
    // 1. Resolve Lagos zone ID
    const lagosRes = await app.inject({
      method: "GET",
      url: "/v1/zones/resolve?lat=6.4474&lng=3.4723"
    });
    const lagosId = lagosRes.json<{ zone: { id: string } }>().zone.id;

    // 2. Sign in as Rider via EMAIL OTP (alternative channel)
    const riderEmail = `rider-${Date.now()}@example.com`;
    const rOtp = await app.inject({
      method: "POST",
      url: "/v1/auth/otp/request",
      payload: { channel: "EMAIL", email: riderEmail }
    });
    const rVerify = await app.inject({
      method: "POST",
      url: "/v1/auth/otp/verify",
      payload: { channel: "EMAIL", email: riderEmail, code: rOtp.json<{ devOtpCode: string }>().devOtpCode }
    });
    const riderToken = rVerify.json<{ accessToken: string }>().accessToken;

    // Rider MUST get 403 Forbidden
    const forbiddenRes = await app.inject({
      method: "PATCH",
      url: `/v1/admin/zones/${lagosId}/pricing-mode`,
      headers: { authorization: `Bearer ${riderToken}` },
      payload: { pricingMode: "FIXED" }
    });
    expect(forbiddenRes.statusCode).toBe(403);

    // 3. Sign in as seeded Super Admin via EMAIL OTP
    const aOtp = await app.inject({
      method: "POST",
      url: "/v1/auth/otp/request",
      payload: { channel: "EMAIL", email: "admin@ryvv.app" }
    });
    const aVerify = await app.inject({
      method: "POST",
      url: "/v1/auth/otp/verify",
      payload: {
        channel: "EMAIL",
        email: "admin@ryvv.app",
        code: aOtp.json<{ devOtpCode: string }>().devOtpCode
      }
    });
    const adminToken = aVerify.json<{ accessToken: string }>().accessToken;

    // Toggle Lagos BIDDING -> FIXED
    const toggleFixed = await app.inject({
      method: "PATCH",
      url: `/v1/admin/zones/${lagosId}/pricing-mode`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { pricingMode: "FIXED" }
    });
    expect(toggleFixed.statusCode).toBe(200);
    expect(toggleFixed.json<{ zone: { pricingMode: string } }>().zone.pricingMode).toBe("FIXED");

    // Toggle back FIXED -> BIDDING
    const toggleBidding = await app.inject({
      method: "PATCH",
      url: `/v1/admin/zones/${lagosId}/pricing-mode`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { pricingMode: "BIDDING" }
    });
    expect(toggleBidding.statusCode).toBe(200);
    expect(toggleBidding.json<{ zone: { pricingMode: string } }>().zone.pricingMode).toBe("BIDDING");

    // Verify immutable audit log was written
    const conn = createDbConnection(DATABASE_URL, { maxConnections: 1 });
    try {
      const [latestAudit] = await conn.db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.action, "ZONE_PRICING_MODE_UPDATED"))
        .orderBy(desc(auditLogs.createdAt))
        .limit(1);

      expect(latestAudit).toBeDefined();
      expect(latestAudit!.resourceId).toBe(lagosId);
    } finally {
      await conn.close();
    }
  });

  it("verifies Google OAuth ID tokens, creates verified users, logs audit trail, and rejects invalid/unverified tokens", async () => {
    const oauthEmail = `google-oauth-${Date.now()}@ryvv.test`;
    const oauthApp = buildApp({
      envOverrides: {
        NODE_ENV: "test",
        DATABASE_URL,
        REDIS_URL,
        OTP_DEV_BYPASS: true
      },
      connectInfra: true,
      googleOAuthVerifier: {
        async verifyIdToken(idToken) {
          if (idToken === "unverified-google-id-token-0001") {
            throw new GoogleOAuthError(401, "GOOGLE_EMAIL_UNVERIFIED", "Email unverified");
          }
          return {
            sub: "google-sub-1234567890",
            email: oauthEmail,
            emailVerified: true,
            fullName: "Adaeze Google Rider",
            avatarUrl: "https://lh3.googleusercontent.com/a/default-user"
          };
        }
      }
    });

    await oauthApp.ready();
    try {
      const rejected = await oauthApp.inject({
        method: "POST",
        url: "/v1/auth/oauth/google",
        payload: { idToken: "unverified-google-id-token-0001", intendedRole: "RIDER" }
      });
      expect(rejected.statusCode).toBe(401);
      expect(rejected.json<{ error: { code: string } }>().error.code).toBe(
        "GOOGLE_EMAIL_UNVERIFIED"
      );

      const okRes = await oauthApp.inject({
        method: "POST",
        url: "/v1/auth/oauth/google",
        payload: { idToken: "valid-google-id-token-00000001", intendedRole: "RIDER" }
      });
      expect(okRes.statusCode).toBe(200);
      const session = okRes.json<{
        accessToken: string;
        refreshToken: string;
        isNewUser: boolean;
        user: { email: string; emailVerified: boolean; fullName: string; role: string };
      }>();
      expect(session.isNewUser).toBe(true);
      expect(session.accessToken.length).toBeGreaterThan(20);
      expect(session.user.email).toBe(oauthEmail);
      expect(session.user.emailVerified).toBe(true);
      expect(session.user.fullName).toBe("Adaeze Google Rider");

      const repeatRes = await oauthApp.inject({
        method: "POST",
        url: "/v1/auth/oauth/google",
        payload: { idToken: "valid-google-id-token-00000001", intendedRole: "RIDER" }
      });
      expect(repeatRes.statusCode).toBe(200);
      expect(repeatRes.json<{ isNewUser: boolean }>().isNewUser).toBe(false);

      const conn = createDbConnection(DATABASE_URL, { maxConnections: 1 });
      try {
        const [auditRow] = await conn.db
          .select()
          .from(auditLogs)
          .where(eq(auditLogs.action, "AUTH_GOOGLE_OAUTH_VERIFIED"))
          .orderBy(desc(auditLogs.createdAt))
          .limit(1);
        expect(auditRow).toBeDefined();
      } finally {
        await conn.close();
      }
    } finally {
      await oauthApp.close();
    }
  });
});

import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import {
  and,
  desc,
  eq,
  isNull,
  otpChallenges,
  refreshSessions,
  users,
  type RyvvDatabase
} from "@ryvv/db";
import {
  googleOAuthSchema,
  normalizePhoneE164,
  refreshTokenSchema,
  requestOtpSchema,
  verifyOtpSchema
} from "@ryvv/shared";
import type { AppEnv } from "../../config/env.js";
import {
  generateOpaqueToken,
  generateSalt,
  generateSixDigitOtp,
  hashOtpCode,
  sha256Hex,
  verifyOtpHash
} from "../../lib/crypto.js";
import type { RedisService } from "../../lib/redis.js";
import { recordAuditLog } from "../audit/audit-service.js";
import type { R2StorageService } from "../drivers/storage-service.js";
import type { createAuthGuards } from "./auth-guard.js";
import { GoogleOAuthError, type GoogleOAuthVerifier } from "./google-oauth.js";
import type { JwtService } from "./jwt.js";
import type { MultiChannelOtpDispatcher } from "./otp-providers.js";

const OTP_TTL_MINUTES = 5;

export interface AuthRoutesDeps {
  db: RyvvDatabase;
  redis: RedisService;
  env: AppEnv;
  jwtService: JwtService;
  otpDispatcher: MultiChannelOtpDispatcher;
  googleOAuthVerifier: GoogleOAuthVerifier;
  guards: ReturnType<typeof createAuthGuards>;
  storageService?: R2StorageService;
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRoutesDeps): void {
  const { db, redis, env, jwtService, otpDispatcher, googleOAuthVerifier, guards, storageService } =
    deps;

  const formatAvatar = (raw: string | null | undefined): string | null => {
    if (!raw) return null;
    if (storageService) return storageService.resolveAvatarUrl(raw, 3600);
    return raw.startsWith("http://") || raw.startsWith("https://") ? raw : null;
  };

  /** POST /v1/auth/otp/request — Multi-channel OTP (WHATSAPP | SMS | EMAIL) */
  app.post("/v1/auth/otp/request", async (request, reply) => {
    const parsed = requestOtpSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
      });
    }

    const { channel, purpose } = parsed.data;
    let normalizedTarget: string;
    try {
      normalizedTarget =
        channel === "EMAIL"
          ? parsed.data.email!.trim().toLowerCase()
          : normalizePhoneE164(parsed.data.phone!);
    } catch (err) {
      return reply.code(400).send({
        error: { code: "INVALID_PHONE", message: (err as Error).message }
      });
    }

    // 1. Per-IP & per-target hourly rate limits (strict anti-SMS-pumping in production; generous for local dev/test)
    const ip = request.ip ?? "unknown";
    const isProd = env.NODE_ENV === "production";
    const ipMaxPerHour = isProd ? 20 : 500;
    const targetMaxPerHour = isProd ? 5 : 100;

    const ipLimit = await redis.checkRateLimit(`otp:ip:${ip}`, ipMaxPerHour, 3600);
    if (!ipLimit.allowed) {
      return reply.code(429).send({
        error: {
          code: "RATE_LIMITED",
          message: "Too many OTP requests from this network.",
          retryAfterSeconds: ipLimit.retryAfterSeconds
        }
      });
    }

    const targetHourly = await redis.checkRateLimit(
      `otp:target:hr:${normalizedTarget}`,
      targetMaxPerHour,
      3600
    );
    if (!targetHourly.allowed) {
      return reply.code(429).send({
        error: {
          code: "OTP_HOURLY_LIMIT",
          message: "Too many verification codes requested. Try again later.",
          retryAfterSeconds: targetHourly.retryAfterSeconds
        }
      });
    }

    // 2. Generate salted SHA-256 OTP challenge
    const code = generateSixDigitOtp();
    const salt = generateSalt();
    const codeHash = hashOtpCode(code, salt);
    const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60_000);

    await db.insert(otpChallenges).values({
      target: normalizedTarget,
      channel,
      purpose,
      codeHash,
      salt,
      expiresAt,
      ipAddress: ip
    });

    const dispatchResult = await otpDispatcher.dispatch({
      target: normalizedTarget,
      channel,
      purpose,
      code,
      ttlMinutes: OTP_TTL_MINUTES
    });

    return reply.code(200).send({
      sent: dispatchResult.delivered,
      channel: dispatchResult.channel,
      provider: dispatchResult.provider,
      expiresInSeconds: OTP_TTL_MINUTES * 60,
      ...(dispatchResult.devCode ? { devOtpCode: dispatchResult.devCode } : {})
    });
  });

  /** POST /v1/auth/otp/verify — Verifies OTP, creates/updates user & issues rotated tokens */
  app.post("/v1/auth/otp/verify", async (request, reply) => {
    const parsed = verifyOtpSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
      });
    }

    const { channel, purpose, code, fullName, intendedRole, deviceInfo } = parsed.data;
    let normalizedTarget: string;
    try {
      normalizedTarget =
        channel === "EMAIL"
          ? parsed.data.email!.trim().toLowerCase()
          : normalizePhoneE164(parsed.data.phone!);
    } catch (err) {
      return reply.code(400).send({
        error: { code: "INVALID_PHONE", message: (err as Error).message }
      });
    }

    const [challenge] = await db
      .select()
      .from(otpChallenges)
      .where(
        and(
          eq(otpChallenges.target, normalizedTarget),
          eq(otpChallenges.purpose, purpose),
          isNull(otpChallenges.consumedAt)
        )
      )
      .orderBy(desc(otpChallenges.createdAt))
      .limit(1);

    if (!challenge) {
      return reply.code(400).send({
        error: { code: "OTP_NOT_FOUND", message: "No active verification code found." }
      });
    }

    if (challenge.expiresAt.getTime() < Date.now()) {
      return reply.code(400).send({
        error: { code: "OTP_EXPIRED", message: "Verification code has expired." }
      });
    }

    if (challenge.attempts >= challenge.maxAttempts) {
      return reply.code(429).send({
        error: { code: "OTP_LOCKED", message: "Maximum verification attempts exceeded." }
      });
    }

    const valid = verifyOtpHash(code, challenge.salt, challenge.codeHash);
    if (!valid) {
      await db
        .update(otpChallenges)
        .set({ attempts: challenge.attempts + 1 })
        .where(eq(otpChallenges.id, challenge.id));

      return reply.code(400).send({
        error: {
          code: "INVALID_OTP",
          message: "Invalid verification code.",
          attemptsRemaining: Math.max(0, challenge.maxAttempts - (challenge.attempts + 1))
        }
      });
    }

    // Mark OTP consumed
    const now = new Date();
    await db
      .update(otpChallenges)
      .set({ consumedAt: now })
      .where(eq(otpChallenges.id, challenge.id));

    // Upsert user by verified channel target
    const isEmail = channel === "EMAIL";
    const [existingUser] = await db
      .select()
      .from(users)
      .where(isEmail ? eq(users.email, normalizedTarget) : eq(users.phoneE164, normalizedTarget))
      .limit(1);

    let userRecord = existingUser;
    if (!userRecord) {
      const [created] = await db
        .insert(users)
        .values({
          phoneE164: isEmail ? null : normalizedTarget,
          email: isEmail ? normalizedTarget : null,
          phoneVerifiedAt: isEmail ? null : now,
          emailVerifiedAt: isEmail ? now : null,
          fullName: fullName ?? null,
          role: intendedRole
        })
        .returning();
      userRecord = created!;
    } else {
      if (!userRecord.isActive || userRecord.deletedAt) {
        return reply.code(403).send({
          error: { code: "ACCOUNT_DISABLED", message: "This account is currently disabled." }
        });
      }
      const nextRole =
        userRecord.role === "RIDER" && intendedRole === "DRIVER"
          ? "DRIVER"
          : userRecord.role;
      const [updated] = await db
        .update(users)
        .set({
          role: nextRole,
          phoneVerifiedAt: isEmail ? userRecord.phoneVerifiedAt : userRecord.phoneVerifiedAt ?? now,
          emailVerifiedAt: isEmail ? userRecord.emailVerifiedAt ?? now : userRecord.emailVerifiedAt,
          fullName: fullName ?? userRecord.fullName,
          updatedAt: now
        })
        .where(eq(users.id, userRecord.id))
        .returning();
      userRecord = updated!;
    }

    // Issue JWT Access Token + Opaque Rotatable Refresh Token
    const refreshToken = generateOpaqueToken();
    const familyId = crypto.randomUUID();
    const refreshExpiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_SECONDS * 1_000);

    await db.insert(refreshSessions).values({
      userId: userRecord.id,
      familyId,
      tokenHash: sha256Hex(refreshToken),
      deviceInfo: deviceInfo ?? null,
      ipAddress: request.ip ?? null,
      expiresAt: refreshExpiresAt
    });

    const accessToken = await jwtService.signAccessToken({
      sub: userRecord.id,
      role: userRecord.role,
      phoneVerified: Boolean(userRecord.phoneVerifiedAt),
      emailVerified: Boolean(userRecord.emailVerifiedAt)
    });

    await recordAuditLog(db, {
      actorUserId: userRecord.id,
      actorRole: userRecord.role,
      action: "AUTH_OTP_VERIFIED",
      resourceType: "user",
      resourceId: userRecord.id,
      afterState: { channel, purpose },
      ipAddress: request.ip ?? null,
      userAgent: request.headers["user-agent"] ?? null
    });

    return reply.code(200).send({
      accessToken,
      refreshToken,
      expiresInSeconds: env.JWT_ACCESS_TTL_SECONDS,
      user: {
        id: userRecord.id,
        role: userRecord.role,
        phoneE164: userRecord.phoneE164,
        email: userRecord.email,
        fullName: userRecord.fullName,
        avatarUrl: formatAvatar(userRecord.avatarUrl),
        phoneVerified: Boolean(userRecord.phoneVerifiedAt),
        emailVerified: Boolean(userRecord.emailVerifiedAt)
      }
    });
  });

  /** POST /v1/auth/oauth/google — Verifies Google ID token & issues RYVV rotated JWT session */
  app.post("/v1/auth/oauth/google", async (request, reply) => {
    const parsed = googleOAuthSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
      });
    }

    const ip = request.ip ?? "unknown";
    const ipLimit = await redis.checkRateLimit(
      `oauth:google:ip:${ip}`,
      env.NODE_ENV === "production" ? 40 : 500,
      3600
    );
    if (!ipLimit.allowed) {
      return reply.code(429).send({
        error: {
          code: "RATE_LIMITED",
          message: "Too many sign-in attempts from this network.",
          retryAfterSeconds: ipLimit.retryAfterSeconds
        }
      });
    }

    let identity;
    try {
      identity = await googleOAuthVerifier.verifyIdToken(parsed.data.idToken);
    } catch (err) {
      if (err instanceof GoogleOAuthError) {
        return reply.code(err.statusCode).send({
          error: { code: err.code, message: err.message }
        });
      }
      throw err;
    }

    const now = new Date();
    const [existingUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, identity.email))
      .limit(1);

    let userRecord = existingUser;
    if (!userRecord) {
      const [created] = await db
        .insert(users)
        .values({
          phoneE164: null,
          email: identity.email,
          phoneVerifiedAt: null,
          emailVerifiedAt: now,
          fullName: identity.fullName,
          avatarUrl: identity.avatarUrl,
          role: parsed.data.intendedRole
        })
        .returning();
      userRecord = created!;
    } else {
      if (!userRecord.isActive || userRecord.deletedAt) {
        return reply.code(403).send({
          error: { code: "ACCOUNT_DISABLED", message: "This account is currently disabled." }
        });
      }
      const nextRole =
        userRecord.role === "RIDER" && parsed.data.intendedRole === "DRIVER"
          ? "DRIVER"
          : userRecord.role;
      const [updated] = await db
        .update(users)
        .set({
          role: nextRole,
          emailVerifiedAt: userRecord.emailVerifiedAt ?? now,
          fullName: userRecord.fullName ?? identity.fullName,
          avatarUrl: userRecord.avatarUrl ?? identity.avatarUrl,
          updatedAt: now
        })
        .where(eq(users.id, userRecord.id))
        .returning();
      userRecord = updated!;
    }

    const refreshToken = generateOpaqueToken();
    const familyId = crypto.randomUUID();
    const refreshExpiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_SECONDS * 1_000);

    await db.insert(refreshSessions).values({
      userId: userRecord.id,
      familyId,
      tokenHash: sha256Hex(refreshToken),
      deviceInfo: parsed.data.deviceInfo ?? null,
      ipAddress: request.ip ?? null,
      expiresAt: refreshExpiresAt
    });

    const accessToken = await jwtService.signAccessToken({
      sub: userRecord.id,
      role: userRecord.role,
      phoneVerified: Boolean(userRecord.phoneVerifiedAt),
      emailVerified: Boolean(userRecord.emailVerifiedAt)
    });

    await recordAuditLog(db, {
      actorUserId: userRecord.id,
      actorRole: userRecord.role,
      action: "AUTH_GOOGLE_OAUTH_VERIFIED",
      resourceType: "user",
      resourceId: userRecord.id,
      afterState: { provider: "google", isNewUser: !existingUser },
      ipAddress: request.ip ?? null,
      userAgent: request.headers["user-agent"] ?? null
    });

    return reply.code(200).send({
      accessToken,
      refreshToken,
      expiresInSeconds: env.JWT_ACCESS_TTL_SECONDS,
      isNewUser: !existingUser,
      user: {
        id: userRecord.id,
        role: userRecord.role,
        phoneE164: userRecord.phoneE164,
        email: userRecord.email,
        fullName: userRecord.fullName,
        avatarUrl: formatAvatar(userRecord.avatarUrl),
        phoneVerified: Boolean(userRecord.phoneVerifiedAt),
        emailVerified: Boolean(userRecord.emailVerifiedAt)
      }
    });
  });

  /** POST /v1/auth/token/refresh — Rotates refresh token with reuse-detection family revocation */
  app.post("/v1/auth/token/refresh", async (request, reply) => {
    const parsed = refreshTokenSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
      });
    }

    const tokenHash = sha256Hex(parsed.data.refreshToken);
    const [session] = await db
      .select()
      .from(refreshSessions)
      .where(eq(refreshSessions.tokenHash, tokenHash))
      .limit(1);

    if (!session) {
      return reply.code(401).send({
        error: { code: "INVALID_REFRESH_TOKEN", message: "Session not found." }
      });
    }

    // Security critical: Replayed/revoked token -> revoke the entire session family immediately!
    if (session.revokedAt || session.replacedBySessionId) {
      await db
        .update(refreshSessions)
        .set({ revokedAt: new Date() })
        .where(eq(refreshSessions.familyId, session.familyId));

      await recordAuditLog(db, {
        actorUserId: session.userId,
        action: "AUTH_REFRESH_REUSE_DETECTED",
        resourceType: "refresh_session_family",
        resourceId: session.familyId,
        ipAddress: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null
      });

      return reply.code(401).send({
        error: {
          code: "TOKEN_REUSE_DETECTED",
          message: "Security alert: session family revoked. Please sign in again."
        }
      });
    }

    if (session.expiresAt.getTime() < Date.now()) {
      return reply.code(401).send({
        error: { code: "REFRESH_TOKEN_EXPIRED", message: "Session expired. Please sign in again." }
      });
    }

    const [userRecord] = await db
      .select()
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);

    if (!userRecord || !userRecord.isActive || userRecord.deletedAt) {
      return reply.code(403).send({
        error: { code: "ACCOUNT_DISABLED", message: "Account is disabled." }
      });
    }

    const nextRefreshToken = generateOpaqueToken();
    const nextExpiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_SECONDS * 1_000);

    const [nextSession] = await db
      .insert(refreshSessions)
      .values({
        userId: userRecord.id,
        familyId: session.familyId,
        tokenHash: sha256Hex(nextRefreshToken),
        deviceInfo: session.deviceInfo,
        ipAddress: request.ip ?? null,
        expiresAt: nextExpiresAt
      })
      .returning();

    await db
      .update(refreshSessions)
      .set({ revokedAt: new Date(), replacedBySessionId: nextSession!.id })
      .where(eq(refreshSessions.id, session.id));

    const accessToken = await jwtService.signAccessToken({
      sub: userRecord.id,
      role: userRecord.role,
      phoneVerified: Boolean(userRecord.phoneVerifiedAt),
      emailVerified: Boolean(userRecord.emailVerifiedAt)
    });

    return reply.code(200).send({
      accessToken,
      refreshToken: nextRefreshToken,
      expiresInSeconds: env.JWT_ACCESS_TTL_SECONDS
    });
  });

  /** POST /v1/auth/logout — Revokes entire refresh token family */
  app.post("/v1/auth/logout", async (request, reply) => {
    const parsed = refreshTokenSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
      });
    }

    const tokenHash = sha256Hex(parsed.data.refreshToken);
    const [session] = await db
      .select()
      .from(refreshSessions)
      .where(eq(refreshSessions.tokenHash, tokenHash))
      .limit(1);

    if (session) {
      await db
        .update(refreshSessions)
        .set({ revokedAt: new Date() })
        .where(eq(refreshSessions.familyId, session.familyId));
    }

    return reply.code(200).send({ loggedOut: true });
  });

  /** GET /v1/auth/me — Returns current authenticated user profile */
  app.get("/v1/auth/me", { preHandler: [guards.requireAuth] }, async (request, reply) => {
    const [userRecord] = await db
      .select()
      .from(users)
      .where(eq(users.id, request.authUser!.sub))
      .limit(1);

    if (!userRecord) {
      return reply.code(404).send({
        error: { code: "USER_NOT_FOUND", message: "User record not found." }
      });
    }

    return reply.code(200).send({
      id: userRecord.id,
      role: userRecord.role,
      phoneE164: userRecord.phoneE164,
      email: userRecord.email,
      fullName: userRecord.fullName,
      avatarUrl: formatAvatar(userRecord.avatarUrl),
      phoneVerified: Boolean(userRecord.phoneVerifiedAt),
      emailVerified: Boolean(userRecord.emailVerifiedAt)
    });
  });

  /** POST /v1/auth/me/avatar/presign — Issues private Cloudflare R2 presigned PUT URL for profile photo */
  app.post(
    "/v1/auth/me/avatar/presign",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      if (!storageService) {
        return reply.code(503).send({
          error: { code: "STORAGE_UNAVAILABLE", message: "Media upload storage is not configured." }
        });
      }
      const body = (request.body ?? {}) as { contentType?: unknown };
      const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
      const contentType =
        typeof body.contentType === "string" && allowedTypes.has(body.contentType)
          ? body.contentType
          : "image/jpeg";

      const presigned = storageService.createAvatarPresignedUpload({
        userId: request.authUser!.sub,
        contentType
      });
      return reply.code(200).send(presigned);
    }
  );

  /** PATCH /v1/auth/me — Updates current authenticated user profile details & avatar */
  app.patch("/v1/auth/me", { preHandler: [guards.requireAuth] }, async (request, reply) => {
    const userId = request.authUser!.sub;
    const body = (request.body ?? {}) as {
      fullName?: unknown;
      email?: unknown;
      avatarStorageKey?: unknown;
    };
    const fullName =
      typeof body.fullName === "string" && body.fullName.trim().length >= 2
        ? body.fullName.trim().slice(0, 120)
        : undefined;
    const email =
      typeof body.email === "string" && body.email.includes("@")
        ? body.email.trim().toLowerCase().slice(0, 160)
        : undefined;
    const avatarStorageKey =
      typeof body.avatarStorageKey === "string" &&
      body.avatarStorageKey.startsWith(`avatars/${userId}/`) &&
      body.avatarStorageKey.length <= 240
        ? `r2:${body.avatarStorageKey}`
        : undefined;

    if (!fullName && !email && !avatarStorageKey) {
      return reply.code(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Provide a valid fullName, email, or avatarStorageKey to update."
        }
      });
    }

    const [updated] = await db
      .update(users)
      .set({
        ...(fullName ? { fullName } : {}),
        ...(email ? { email } : {}),
        ...(avatarStorageKey ? { avatarUrl: avatarStorageKey } : {}),
        updatedAt: new Date()
      })
      .where(eq(users.id, userId))
      .returning();

    if (!updated) {
      return reply.code(404).send({
        error: { code: "USER_NOT_FOUND", message: "User record not found." }
      });
    }

    return reply.code(200).send({
      id: updated.id,
      role: updated.role,
      phoneE164: updated.phoneE164,
      email: updated.email,
      fullName: updated.fullName,
      avatarUrl: formatAvatar(updated.avatarUrl),
      phoneVerified: Boolean(updated.phoneVerifiedAt),
      emailVerified: Boolean(updated.emailVerifiedAt)
    });
  });

  /**
   * DELETE /v1/auth/me — In-app account deletion (Apple App Store Guideline 5.1.1(v) compliance).
   * Soft-deletes user, revokes all active refresh sessions, and logs an immutable audit entry.
   */
  app.delete("/v1/auth/me", { preHandler: [guards.requireAuth] }, async (request, reply) => {
    const userId = request.authUser!.sub;
    const now = new Date();

    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!existing) {
      return reply.code(404).send({
        error: { code: "USER_NOT_FOUND", message: "User record not found." }
      });
    }

    await db
      .update(users)
      .set({
        isActive: false,
        deletedAt: now,
        updatedAt: now
      })
      .where(eq(users.id, userId));

    await db
      .update(refreshSessions)
      .set({ revokedAt: now })
      .where(eq(refreshSessions.userId, userId));

    await recordAuditLog(db, {
      actorUserId: userId,
      actorRole: request.authUser!.role,
      action: "AUTH_ACCOUNT_DELETED",
      resourceType: "user",
      resourceId: userId,
      ipAddress: request.ip ?? null,
      userAgent: request.headers["user-agent"] ?? null
    });

    return reply.code(200).send({ deleted: true, deletedAtIso: now.toISOString() });
  });
}

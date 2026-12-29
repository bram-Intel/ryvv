import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  and,
  broadcastCampaigns,
  desc,
  devicePushTokens,
  driverProfiles,
  eq,
  inArray,
  promoCodes,
  refreshSessions,
  sql,
  trips,
  users,
  type RyvvDatabase
} from "@ryvv/db";
import { USER_ROLES } from "@ryvv/shared";
import type { AppEnv } from "../../config/env.js";
import { recordAuditLog } from "../audit/audit-service.js";
import type { createAuthGuards } from "../identity/auth-guard.js";
import type { PushNotificationService } from "../notifications/push-service.js";

export interface AdminGrowthRoutesDeps {
  db: RyvvDatabase;
  env: AppEnv;
  pushService: PushNotificationService;
  guards: ReturnType<typeof createAuthGuards>;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendBroadcastEmailViaResend(params: {
  apiKey: string;
  from: string;
  to: string;
  recipientName: string | null;
  title: string;
  body: string;
}): Promise<boolean> {
  const greeting = params.recipientName ? `Hi ${escapeHtml(params.recipientName)},` : "Hello from RYVV,";
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #0B1220; color: #F8FAFC; border-radius: 18px; overflow: hidden; border: 1px solid #1E293B;">
      <div style="background: linear-gradient(135deg, #0B4FD9 0%, #18A0FB 100%); padding: 24px 28px;">
        <div style="font-size: 11px; font-weight: 800; letter-spacing: 2px; text-transform: uppercase; opacity: 0.9;">RYVV · LAGOS</div>
        <h1 style="margin: 8px 0 0; font-size: 22px; line-height: 1.3; color: #FFFFFF;">${escapeHtml(params.title)}</h1>
      </div>
      <div style="padding: 26px 28px; color: #E2E8F0; font-size: 15px; line-height: 1.65;">
        <p style="margin: 0 0 14px; font-weight: 600; color: #FFFFFF;">${greeting}</p>
        <p style="margin: 0 0 22px; white-space: pre-line;">${escapeHtml(params.body)}</p>
        <a href="https://ryvv.net" style="display: inline-block; background: #0B4FD9; color: #FFFFFF; text-decoration: none; font-weight: 700; padding: 12px 22px; border-radius: 999px; font-size: 14px;">Open RYVV</a>
      </div>
      <div style="padding: 16px 28px; border-top: 1px solid #1E293B; color: #94A3B8; font-size: 12px;">
        RYVV Technologies Limited · Ride your visions velocity
      </div>
    </div>
  `;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: params.from,
      to: [params.to],
      subject: params.title,
      html
    })
  }).catch(() => null);

  return Boolean(res?.ok);
}

export function registerAdminGrowthRoutes(
  app: FastifyInstance,
  deps: AdminGrowthRoutesDeps
): void {
  const { db, env, pushService, guards } = deps;

  // ============================================================================
  // 1. RIDERS & USERS MANAGEMENT
  // ============================================================================

  /** GET /v1/admin/users — Searchable directory of Riders, Drivers, and Admin accounts */
  app.get(
    "/v1/admin/users",
    { preHandler: [guards.requireRoles("ADMIN", "OPS")] },
    async (request) => {
      const query = z
        .object({
          role: z.string().optional(),
          q: z.string().trim().max(80).optional(),
          limit: z.coerce.number().int().min(1).max(200).default(100)
        })
        .parse(request.query ?? {});

      const filters = [];
      if (query.role && query.role !== "ALL" && USER_ROLES.includes(query.role as never)) {
        filters.push(eq(users.role, query.role as never));
      }
      if (query.q && query.q.length > 0) {
        const pattern = `%${query.q}%`;
        filters.push(
          sql`(${users.fullName} ILIKE ${pattern} OR ${users.email} ILIKE ${pattern} OR ${users.phoneE164} ILIKE ${pattern})`
        );
      }

      const rows = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          phoneE164: users.phoneE164,
          role: users.role,
          isActive: users.isActive,
          emailVerifiedAt: users.emailVerifiedAt,
          phoneVerifiedAt: users.phoneVerifiedAt,
          createdAt: users.createdAt
        })
        .from(users)
        .where(filters.length > 0 ? and(...filters) : undefined)
        .orderBy(desc(users.createdAt))
        .limit(query.limit);

      const userIds = rows.map((r) => r.id);
      const [riderTripsAgg, pushTokensAgg] =
        userIds.length > 0
          ? await Promise.all([
              db
                .select({
                  riderId: trips.riderId,
                  count: sql<number>`count(*)::int`
                })
                .from(trips)
                .where(inArray(trips.riderId, userIds))
                .groupBy(trips.riderId),
              db
                .select({
                  userId: devicePushTokens.userId,
                  count: sql<number>`count(*)::int`
                })
                .from(devicePushTokens)
                .where(inArray(devicePushTokens.userId, userIds))
                .groupBy(devicePushTokens.userId)
            ])
          : [[], []];

      const tripCountMap = new Map(riderTripsAgg.map((r) => [r.riderId, Number(r.count)]));
      const pushCountMap = new Map(pushTokensAgg.map((r) => [r.userId, Number(r.count)]));

      return {
        users: rows.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          phoneE164: u.phoneE164,
          role: u.role,
          isActive: u.isActive,
          verified: Boolean(u.emailVerifiedAt || u.phoneVerifiedAt),
          ridesCount: tripCountMap.get(u.id) ?? 0,
          pushDevicesCount: pushCountMap.get(u.id) ?? 0,
          createdAt: u.createdAt.toISOString()
        }))
      };
    }
  );

  /** PATCH /v1/admin/users/:userId — Activate/suspend a user or update role (audit logged) */
  app.patch(
    "/v1/admin/users/:userId",
    { preHandler: [guards.requireRoles("ADMIN", "OPS")] },
    async (request, reply) => {
      const params = z.object({ userId: z.string().uuid() }).safeParse(request.params);
      const body = z
        .object({
          isActive: z.boolean().optional(),
          role: z.enum(USER_ROLES).optional(),
          reason: z.string().trim().max(240).optional()
        })
        .safeParse(request.body);

      if (!params.success || !body.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid user update payload." }
        });
      }

      if (params.data.userId === request.authUser!.sub && body.data.isActive === false) {
        return reply.code(400).send({
          error: { code: "SELF_SUSPEND_BLOCKED", message: "You cannot suspend your own admin account." }
        });
      }

      // Only ADMIN can elevate/change roles
      if (body.data.role && request.authUser!.role !== "ADMIN") {
        return reply.code(403).send({
          error: { code: "FORBIDDEN", message: "Only Super Admins can change user roles." }
        });
      }

      const [existing] = await db
        .select()
        .from(users)
        .where(eq(users.id, params.data.userId))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({
          error: { code: "USER_NOT_FOUND", message: "User not found." }
        });
      }

      const now = new Date();
      const [updated] = await db
        .update(users)
        .set({
          ...(typeof body.data.isActive === "boolean" ? { isActive: body.data.isActive } : {}),
          ...(body.data.role ? { role: body.data.role } : {}),
          updatedAt: now
        })
        .where(eq(users.id, existing.id))
        .returning();

      // Immediately revoke active mobile/web sessions if account is suspended
      if (body.data.isActive === false) {
        await db
          .update(refreshSessions)
          .set({ revokedAt: now })
          .where(eq(refreshSessions.userId, existing.id));
      }

      await recordAuditLog(db, {
        actorUserId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: "ADMIN_USER_UPDATED",
        resourceType: "user",
        resourceId: existing.id,
        beforeState: { isActive: existing.isActive, role: existing.role },
        afterState: {
          isActive: updated!.isActive,
          role: updated!.role,
          ...(body.data.reason ? { reason: body.data.reason } : {})
        },
        ipAddress: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null
      });

      return reply.code(200).send({ user: updated });
    }
  );

  // ============================================================================
  // 2. RIDER PROMO CODES
  // ============================================================================

  /** GET /v1/admin/promos */
  app.get(
    "/v1/admin/promos",
    { preHandler: [guards.requireRoles("ADMIN", "OPS", "FINANCE")] },
    async () => {
      const rows = await db
        .select()
        .from(promoCodes)
        .orderBy(desc(promoCodes.createdAt))
        .limit(100);
      return { promos: rows };
    }
  );

  /** POST /v1/admin/promos — Create rider promo code (e.g. LAGOS20 or WELCOME500) */
  app.post(
    "/v1/admin/promos",
    { preHandler: [guards.requireRoles("ADMIN", "FINANCE")] },
    async (request, reply) => {
      const body = z
        .object({
          code: z.string().trim().min(3).max(28),
          description: z.string().trim().max(160).optional(),
          discountType: z.enum(["PERCENT", "FIXED_KOBO"]).default("PERCENT"),
          discountValue: z.number().int().positive(),
          maxDiscountKobo: z.number().int().positive().nullable().optional(),
          maxUses: z.number().int().positive().nullable().optional(),
          audience: z.enum(["ALL", "NEW_RIDERS"]).default("ALL"),
          expiresAtIso: z.string().datetime().nullable().optional()
        })
        .safeParse(request.body);

      if (!body.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid promo code payload." }
        });
      }

      const cleanCode = body.data.code
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, "")
        .slice(0, 28);
      if (cleanCode.length < 3) {
        return reply.code(400).send({
          error: {
            code: "INVALID_CODE",
            message: "Promo code must contain at least 3 letters or digits."
          }
        });
      }

      if (body.data.discountType === "PERCENT" && body.data.discountValue > 100) {
        return reply.code(400).send({
          error: { code: "INVALID_PERCENT", message: "Percentage discount cannot exceed 100%." }
        });
      }

      const [existing] = await db
        .select({ id: promoCodes.id })
        .from(promoCodes)
        .where(eq(promoCodes.code, cleanCode))
        .limit(1);
      if (existing) {
        return reply.code(409).send({
          error: { code: "PROMO_EXISTS", message: `Promo code '${cleanCode}' already exists.` }
        });
      }

      const [created] = await db
        .insert(promoCodes)
        .values({
          code: cleanCode,
          description: body.data.description ?? null,
          discountType: body.data.discountType,
          discountValue: body.data.discountValue,
          maxDiscountKobo: body.data.maxDiscountKobo ?? null,
          maxUses: body.data.maxUses ?? null,
          audience: body.data.audience,
          expiresAt: body.data.expiresAtIso ? new Date(body.data.expiresAtIso) : null,
          isActive: true,
          createdByUserId: request.authUser!.sub
        })
        .returning();

      await recordAuditLog(db, {
        actorUserId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: "PROMO_CODE_CREATED",
        resourceType: "promo_code",
        resourceId: created!.id,
        afterState: {
          code: created!.code,
          discountType: created!.discountType,
          discountValue: created!.discountValue
        }
      });

      return reply.code(201).send({ promo: created });
    }
  );

  /** PATCH /v1/admin/promos/:id — Toggle promo active/paused */
  app.patch(
    "/v1/admin/promos/:id",
    { preHandler: [guards.requireRoles("ADMIN", "FINANCE")] },
    async (request, reply) => {
      const params = z.object({ id: z.string().uuid() }).safeParse(request.params);
      const body = z.object({ isActive: z.boolean() }).safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid promo update payload." }
        });
      }

      const [updated] = await db
        .update(promoCodes)
        .set({ isActive: body.data.isActive, updatedAt: new Date() })
        .where(eq(promoCodes.id, params.data.id))
        .returning();

      if (!updated) {
        return reply.code(404).send({
          error: { code: "PROMO_NOT_FOUND", message: "Promo code not found." }
        });
      }

      await recordAuditLog(db, {
        actorUserId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: "PROMO_CODE_TOGGLED",
        resourceType: "promo_code",
        resourceId: updated.id,
        afterState: { code: updated.code, isActive: updated.isActive }
      });

      return reply.code(200).send({ promo: updated });
    }
  );

  /** DELETE /v1/admin/promos/:id */
  app.delete(
    "/v1/admin/promos/:id",
    { preHandler: [guards.requireRoles("ADMIN", "FINANCE")] },
    async (request, reply) => {
      const params = z.object({ id: z.string().uuid() }).safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid id." } });
      }
      const [deleted] = await db
        .delete(promoCodes)
        .where(eq(promoCodes.id, params.data.id))
        .returning();
      if (!deleted) {
        return reply.code(404).send({ error: { code: "PROMO_NOT_FOUND", message: "Promo not found." } });
      }
      return reply.code(200).send({ deleted: true, id: deleted.id });
    }
  );

  // ============================================================================
  // 3. PUSH & EMAIL BROADCAST CAMPAIGNS
  // ============================================================================

  /** GET /v1/admin/broadcasts — Campaign history + registered mobile device counts */
  app.get(
    "/v1/admin/broadcasts",
    { preHandler: [guards.requireRoles("ADMIN", "OPS")] },
    async () => {
      const [campaigns, tokenCounts] = await Promise.all([
        db
          .select()
          .from(broadcastCampaigns)
          .orderBy(desc(broadcastCampaigns.createdAt))
          .limit(50),
        db
          .select({
            appRole: devicePushTokens.appRole,
            count: sql<number>`count(*)::int`
          })
          .from(devicePushTokens)
          .groupBy(devicePushTokens.appRole)
      ]);

      const riderDevices = tokenCounts
        .filter((t) => t.appRole === "RIDER")
        .reduce((acc, r) => acc + Number(r.count), 0);
      const driverDevices = tokenCounts
        .filter((t) => t.appRole === "DRIVER")
        .reduce((acc, r) => acc + Number(r.count), 0);

      return {
        campaigns: campaigns.map((c) => ({
          ...c,
          createdAt: c.createdAt.toISOString()
        })),
        stats: {
          totalPushDevices: riderDevices + driverDevices,
          riderDevices,
          driverDevices,
          fcmConfigured: pushService.isFcmConfigured(),
          emailConfigured: Boolean(env.RESEND_API_KEY)
        }
      };
    }
  );

  /** POST /v1/admin/broadcasts — Dispatch live Push (FCM/Expo) &/or Email (Resend) campaign */
  app.post(
    "/v1/admin/broadcasts",
    { preHandler: [guards.requireRoles("ADMIN", "OPS")] },
    async (request, reply) => {
      const body = z
        .object({
          title: z.string().trim().min(2).max(120),
          body: z.string().trim().min(3).max(1200),
          channels: z.array(z.enum(["PUSH", "EMAIL"])).min(1),
          audience: z.enum(["ALL", "RIDERS", "DRIVERS", "APPROVED_DRIVERS"]).default("ALL")
        })
        .safeParse(request.body);

      if (!body.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Provide title, body, and at least one channel." }
        });
      }

      const channels = Array.from(new Set(body.data.channels));
      let recipients: Array<{ id: string; email: string | null; fullName: string | null }> = [];

      if (body.data.audience === "APPROVED_DRIVERS") {
        recipients = await db
          .select({ id: users.id, email: users.email, fullName: users.fullName })
          .from(driverProfiles)
          .innerJoin(users, eq(driverProfiles.userId, users.id))
          .where(and(eq(driverProfiles.status, "APPROVED"), eq(users.isActive, true)))
          .limit(500);
      } else {
        const roleFilter =
          body.data.audience === "RIDERS"
            ? eq(users.role, "RIDER")
            : body.data.audience === "DRIVERS"
              ? eq(users.role, "DRIVER")
              : undefined;
        recipients = await db
          .select({ id: users.id, email: users.email, fullName: users.fullName })
          .from(users)
          .where(roleFilter ? and(eq(users.isActive, true), roleFilter) : eq(users.isActive, true))
          .limit(500);
      }

      if (recipients.length === 0) {
        return reply.code(400).send({
          error: { code: "NO_RECIPIENTS", message: "No active users match this audience." }
        });
      }

      let pushSent = 0;
      let pushFailed = 0;
      let emailSent = 0;
      let emailFailed = 0;

      if (channels.includes("PUSH")) {
        const res = await pushService.sendToUsers(
          recipients.map((r) => r.id),
          {
            title: body.data.title,
            body: body.data.body,
            data: { type: "ADMIN_BROADCAST", audience: body.data.audience }
          }
        );
        pushSent = res.sent;
        pushFailed = res.failed;
      }

      if (channels.includes("EMAIL") && env.RESEND_API_KEY && env.NODE_ENV !== "test") {
        const emailRecipients = recipients.filter((r) => Boolean(r.email));
        const batchSize = 4;
        for (let i = 0; i < emailRecipients.length; i += batchSize) {
          const batch = emailRecipients.slice(i, i + batchSize);
          await Promise.all(
            batch.map(async (r) => {
              const ok = await sendBroadcastEmailViaResend({
                apiKey: env.RESEND_API_KEY!,
                from: env.EMAIL_FROM,
                to: r.email!,
                recipientName: r.fullName,
                title: body.data.title,
                body: body.data.body
              });
              if (ok) emailSent++;
              else emailFailed++;
            })
          );
        }
      }

      const [campaign] = await db
        .insert(broadcastCampaigns)
        .values({
          title: body.data.title,
          body: body.data.body,
          channels,
          audience: body.data.audience,
          targetCount: recipients.length,
          pushSent,
          pushFailed,
          emailSent,
          emailFailed,
          sentByUserId: request.authUser!.sub
        })
        .returning();

      await recordAuditLog(db, {
        actorUserId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: "ADMIN_BROADCAST_SENT",
        resourceType: "broadcast_campaign",
        resourceId: campaign!.id,
        afterState: {
          audience: body.data.audience,
          channels,
          targetCount: recipients.length,
          pushSent,
          emailSent
        }
      });

      return reply.code(201).send({
        campaign: {
          ...campaign!,
          createdAt: campaign!.createdAt.toISOString()
        }
      });
    }
  );
}

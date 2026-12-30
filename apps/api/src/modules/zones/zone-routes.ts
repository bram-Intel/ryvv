import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  and,
  cachedPlaces,
  desc,
  eq,
  serviceZones,
  sql,
  vehicleCategories,
  type RyvvDatabase
} from "@ryvv/db";
import { PRICING_MODES } from "@ryvv/shared";
import { recordAuditLog } from "../audit/audit-service.js";
import type { createAuthGuards } from "../identity/auth-guard.js";

const resolveZoneQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180)
});

const placeSearchQuerySchema = z.object({
  q: z.string().min(2).max(100),
  zoneId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(20).default(8)
});

const patchPricingModeBodySchema = z.object({
  pricingMode: z.enum(PRICING_MODES),
  reason: z.string().trim().max(240).optional()
});

const patchBookingFeeBodySchema = z.object({
  /** Transparent rider digital booking fee in kobo (e.g., 10000 = ₦100, 15000 = ₦150; max ₦1,000) */
  digitalBookingFeeKobo: z.number().int().min(0).max(100_000),
  reason: z.string().trim().max(240).optional()
});

const patchCategoryCommissionBodySchema = z.object({
  commissionBps: z.number().int().min(0).max(5_000),
  promoCommissionBps: z.number().int().min(0).max(5_000).nullable().optional(),
  promoLabel: z.string().trim().max(80).nullable().optional(),
  promoStartsAtIso: z.string().datetime().nullable().optional(),
  promoEndsAtIso: z.string().datetime().nullable().optional(),
  reason: z.string().trim().max(240).optional()
});

export interface ZoneRoutesDeps {
  db: RyvvDatabase;
  guards: ReturnType<typeof createAuthGuards>;
}

interface ResolvedZoneCacheEntry {
  zone: {
    id: string;
    slug: string;
    name: string;
    stateCode: string;
    currency: string;
    pricingMode: string;
    stateLevyKobo: number;
    digitalBookingFeeKobo: number;
    requiredKycDocs: string[];
  } | null;
  categories: Array<typeof vehicleCategories.$inferSelect>;
  expiresAtMs: number;
}

const ZONE_CELL_LRU_MAX = 1_000;
const ZONE_CELL_TTL_MS = 300_000; // 5 minutes
const zoneCellCache = new Map<string, ResolvedZoneCacheEntry>();

function clearZoneCellCache(): void {
  zoneCellCache.clear();
}

function getZoneCellCache(key: string): ResolvedZoneCacheEntry | null {
  const hit = zoneCellCache.get(key);
  if (!hit) return null;
  if (Date.now() >= hit.expiresAtMs) {
    zoneCellCache.delete(key);
    return null;
  }
  zoneCellCache.delete(key);
  zoneCellCache.set(key, hit);
  return hit;
}

function setZoneCellCache(key: string, entry: Omit<ResolvedZoneCacheEntry, "expiresAtMs">): void {
  if (zoneCellCache.has(key)) {
    zoneCellCache.delete(key);
  } else if (zoneCellCache.size >= ZONE_CELL_LRU_MAX) {
    const oldest = zoneCellCache.keys().next().value;
    if (oldest !== undefined) zoneCellCache.delete(oldest);
  }
  zoneCellCache.set(key, { ...entry, expiresAtMs: Date.now() + ZONE_CELL_TTL_MS });
}

export function registerZoneRoutes(app: FastifyInstance, deps: ZoneRoutesDeps): void {
  const { db, guards } = deps;

  /** GET /v1/zones — Lists active service zones (Lagos, Abuja, etc.) and vehicle categories */
  app.get("/v1/zones", async () => {
    const zones = await db
      .select({
        id: serviceZones.id,
        slug: serviceZones.slug,
        name: serviceZones.name,
        stateCode: serviceZones.stateCode,
        currency: serviceZones.currency,
        pricingMode: serviceZones.pricingMode,
        stateLevyKobo: serviceZones.stateLevyKobo,
        digitalBookingFeeKobo: serviceZones.digitalBookingFeeKobo,
        requiredKycDocs: serviceZones.requiredKycDocs,
        isActive: serviceZones.isActive
      })
      .from(serviceZones)
      .where(eq(serviceZones.isActive, true));

    const categories = await db
      .select()
      .from(vehicleCategories)
      .where(eq(vehicleCategories.isActive, true));

    return {
      zones: zones.map((zone) => ({
        ...zone,
        categories: categories.filter((c) => c.zoneId === zone.id)
      }))
    };
  });

  /**
   * GET /v1/zones/resolve?lat=...&lng=...
   * O(log Z) PostGIS ST_Contains lookup via GiST spatial index.
   */
  app.get("/v1/zones/resolve", async (request, reply) => {
    const parsed = resolveZoneQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
      });
    }

    const { lat, lng } = parsed.data;
    const cellKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
    if (process.env.NODE_ENV !== "test") {
      const cached = getZoneCellCache(cellKey);
      if (cached) {
        if (!cached.zone) {
          return reply.code(404).send({
            supported: false,
            error: {
              code: "OUTSIDE_SERVICE_AREA",
              message: "RYVV does not operate in this area yet."
            }
          });
        }
        return reply.code(200).send({
          supported: true,
          zone: cached.zone,
          categories: cached.categories
        });
      }
    }

    const [zone] = await db
      .select({
        id: serviceZones.id,
        slug: serviceZones.slug,
        name: serviceZones.name,
        stateCode: serviceZones.stateCode,
        currency: serviceZones.currency,
        pricingMode: serviceZones.pricingMode,
        stateLevyKobo: serviceZones.stateLevyKobo,
        digitalBookingFeeKobo: serviceZones.digitalBookingFeeKobo,
        requiredKycDocs: serviceZones.requiredKycDocs
      })
      .from(serviceZones)
      .where(
        and(
          eq(serviceZones.isActive, true),
          sql`ST_Contains(${serviceZones.boundaryGeom}, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326))`
        )
      )
      .limit(1);

    if (!zone) {
      if (process.env.NODE_ENV !== "test") {
        setZoneCellCache(cellKey, { zone: null, categories: [] });
      }
      return reply.code(404).send({
        supported: false,
        error: {
          code: "OUTSIDE_SERVICE_AREA",
          message: "RYVV does not operate in this area yet."
        }
      });
    }

    const categories = await db
      .select()
      .from(vehicleCategories)
      .where(and(eq(vehicleCategories.zoneId, zone.id), eq(vehicleCategories.isActive, true)));

    if (process.env.NODE_ENV !== "test") {
      setZoneCellCache(cellKey, { zone, categories });
    }

    return reply.code(200).send({
      supported: true,
      zone,
      categories
    });
  });

  /**
   * GET /v1/zones/places/search?q=lekki&zoneId=...
   * Uses PostgreSQL pg_trgm GIN index to resolve local landmarks before touching paid Google Places API.
   */
  app.get("/v1/zones/places/search", async (request, reply) => {
    const parsed = placeSearchQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
      });
    }

    const { q, zoneId, limit } = parsed.data;
    const pattern = `%${q}%`;

    const conditions = [
      sql`(${cachedPlaces.name} ILIKE ${pattern} OR ${cachedPlaces.address} ILIKE ${pattern} OR similarity(${cachedPlaces.name}, ${q}) > 0.25)`
    ];
    if (zoneId) {
      conditions.push(eq(cachedPlaces.zoneId, zoneId));
    }

    const places = await db
      .select({
        id: cachedPlaces.id,
        zoneId: cachedPlaces.zoneId,
        name: cachedPlaces.name,
        address: cachedPlaces.address,
        placeId: cachedPlaces.placeId,
        lat: cachedPlaces.lat,
        lng: cachedPlaces.lng
      })
      .from(cachedPlaces)
      .where(and(...conditions))
      .orderBy(desc(sql`similarity(${cachedPlaces.name}, ${q})`), desc(cachedPlaces.hitCount))
      .limit(limit);

    return reply.code(200).send({ source: "ryvv_local_cache", places });
  });

  /**
   * PATCH /v1/admin/zones/:id/pricing-mode
   * Live Admin toggle between FIXED (Bolt/Uber), BIDDING (inDrive), or HYBRID — audited immutably.
   */
  app.patch(
    "/v1/admin/zones/:id/pricing-mode",
    { preHandler: [guards.requireRoles("ADMIN", "OPS")] },
    async (request, reply) => {
      const params = z.object({ id: z.string().uuid() }).safeParse(request.params);
      const body = patchPricingModeBodySchema.safeParse(request.body);

      if (!params.success || !body.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid zone ID or pricingMode." }
        });
      }

      const [existing] = await db
        .select({
          id: serviceZones.id,
          slug: serviceZones.slug,
          pricingMode: serviceZones.pricingMode
        })
        .from(serviceZones)
        .where(eq(serviceZones.id, params.data.id))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({
          error: { code: "ZONE_NOT_FOUND", message: "Service zone not found." }
        });
      }

      const [updated] = await db
        .update(serviceZones)
        .set({
          pricingMode: body.data.pricingMode,
          updatedAt: new Date()
        })
        .where(eq(serviceZones.id, existing.id))
        .returning({
          id: serviceZones.id,
          slug: serviceZones.slug,
          name: serviceZones.name,
          pricingMode: serviceZones.pricingMode,
          updatedAt: serviceZones.updatedAt
        });

      await recordAuditLog(db, {
        actorUserId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: "ZONE_PRICING_MODE_UPDATED",
        resourceType: "service_zone",
        resourceId: existing.id,
        beforeState: { pricingMode: existing.pricingMode },
        afterState: {
          pricingMode: body.data.pricingMode,
          ...(body.data.reason ? { reason: body.data.reason } : {})
        },
        ipAddress: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null
      });

      clearZoneCellCache();
      return reply.code(200).send({ zone: updated });
    }
  );

  /**
   * PATCH /v1/admin/zones/:id/booking-fee
   * Configures the transparent rider booking fee on Paystack digital rides (audit logged).
   */
  app.patch(
    "/v1/admin/zones/:id/booking-fee",
    { preHandler: [guards.requireRoles("ADMIN", "FINANCE")] },
    async (request, reply) => {
      const params = z.object({ id: z.string().uuid() }).safeParse(request.params);
      const body = patchBookingFeeBodySchema.safeParse(request.body);

      if (!params.success || !body.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid zone ID or booking fee." }
        });
      }

      const [existing] = await db
        .select({
          id: serviceZones.id,
          digitalBookingFeeKobo: serviceZones.digitalBookingFeeKobo
        })
        .from(serviceZones)
        .where(eq(serviceZones.id, params.data.id))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({
          error: { code: "ZONE_NOT_FOUND", message: "Service zone not found." }
        });
      }

      const [updated] = await db
        .update(serviceZones)
        .set({
          digitalBookingFeeKobo: body.data.digitalBookingFeeKobo,
          updatedAt: new Date()
        })
        .where(eq(serviceZones.id, existing.id))
        .returning({
          id: serviceZones.id,
          slug: serviceZones.slug,
          name: serviceZones.name,
          digitalBookingFeeKobo: serviceZones.digitalBookingFeeKobo,
          updatedAt: serviceZones.updatedAt
        });

      await recordAuditLog(db, {
        actorUserId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: "ZONE_BOOKING_FEE_UPDATED",
        resourceType: "service_zone",
        resourceId: existing.id,
        beforeState: { digitalBookingFeeKobo: existing.digitalBookingFeeKobo },
        afterState: {
          digitalBookingFeeKobo: body.data.digitalBookingFeeKobo,
          ...(body.data.reason ? { reason: body.data.reason } : {})
        },
        ipAddress: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null
      });

      clearZoneCellCache();
      return reply.code(200).send({ zone: updated });
    }
  );

  /**
   * PATCH /v1/admin/zones/:zoneId/categories/:categoryId/commission
   * Updates category standard commission and optional time-bound promotional commission.
   * Writes immutable audit_logs entry; never retroactively alters previously completed rides.
   */
  app.patch(
    "/v1/admin/zones/:zoneId/categories/:categoryId/commission",
    { preHandler: [guards.requireRoles("ADMIN", "FINANCE")] },
    async (request, reply) => {
      const params = z
        .object({ zoneId: z.string().uuid(), categoryId: z.string().uuid() })
        .safeParse(request.params);
      const body = patchCategoryCommissionBodySchema.safeParse(request.body);

      if (!params.success || !body.success) {
        return reply.code(400).send({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid commission configuration payload.",
            details: body.success ? undefined : body.error.flatten()
          }
        });
      }

      const [existing] = await db
        .select()
        .from(vehicleCategories)
        .where(
          and(
            eq(vehicleCategories.id, params.data.categoryId),
            eq(vehicleCategories.zoneId, params.data.zoneId)
          )
        )
        .limit(1);

      if (!existing) {
        return reply.code(404).send({
          error: { code: "CATEGORY_NOT_FOUND", message: "Vehicle category not found in this zone." }
        });
      }

      const nextPromoBps =
        body.data.promoCommissionBps === undefined
          ? existing.promoCommissionBps
          : body.data.promoCommissionBps;
      const nextPromoLabel =
        nextPromoBps === null
          ? null
          : body.data.promoLabel === undefined
            ? existing.promoLabel
            : body.data.promoLabel;
      const nextPromoStartsAt =
        nextPromoBps === null
          ? null
          : body.data.promoStartsAtIso === undefined
            ? existing.promoStartsAt
            : body.data.promoStartsAtIso
              ? new Date(body.data.promoStartsAtIso)
              : null;
      const nextPromoEndsAt =
        nextPromoBps === null
          ? null
          : body.data.promoEndsAtIso === undefined
            ? existing.promoEndsAt
            : body.data.promoEndsAtIso
              ? new Date(body.data.promoEndsAtIso)
              : null;

      if (
        nextPromoStartsAt &&
        nextPromoEndsAt &&
        nextPromoEndsAt.getTime() <= nextPromoStartsAt.getTime()
      ) {
        return reply.code(400).send({
          error: {
            code: "INVALID_PROMO_WINDOW",
            message: "Promotional end date must be after the start date."
          }
        });
      }

      const now = new Date();
      const [updated] = await db
        .update(vehicleCategories)
        .set({
          commissionBps: body.data.commissionBps,
          promoCommissionBps: nextPromoBps,
          promoLabel: nextPromoLabel,
          promoStartsAt: nextPromoStartsAt,
          promoEndsAt: nextPromoEndsAt,
          updatedAt: now
        })
        .where(eq(vehicleCategories.id, existing.id))
        .returning();

      await recordAuditLog(db, {
        actorUserId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: "CATEGORY_COMMISSION_UPDATED",
        resourceType: "vehicle_category",
        resourceId: existing.id,
        beforeState: {
          zoneId: existing.zoneId,
          code: existing.code,
          commissionBps: existing.commissionBps,
          promoCommissionBps: existing.promoCommissionBps,
          promoLabel: existing.promoLabel,
          promoStartsAt: existing.promoStartsAt?.toISOString() ?? null,
          promoEndsAt: existing.promoEndsAt?.toISOString() ?? null
        },
        afterState: {
          zoneId: existing.zoneId,
          code: existing.code,
          commissionBps: updated!.commissionBps,
          promoCommissionBps: updated!.promoCommissionBps,
          promoLabel: updated!.promoLabel,
          promoStartsAt: updated!.promoStartsAt?.toISOString() ?? null,
          promoEndsAt: updated!.promoEndsAt?.toISOString() ?? null,
          ...(body.data.reason ? { reason: body.data.reason } : {})
        },
        ipAddress: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null
      });

      clearZoneCellCache();
      return reply.code(200).send({
        category: updated,
        note: "Applies to new rides only; previously completed trips remain unchanged."
      });
    }
  );

  /**
   * PATCH /v1/admin/zones/:zoneId/categories/:categoryId/pricing-mode
   * Per-category Fair Bidding vs Fixed Fare override used when zone pricingMode is HYBRID.
   */
  app.patch(
    "/v1/admin/zones/:zoneId/categories/:categoryId/pricing-mode",
    { preHandler: [guards.requireRoles("ADMIN", "OPS")] },
    async (request, reply) => {
      const params = z
        .object({ zoneId: z.string().uuid(), categoryId: z.string().uuid() })
        .safeParse(request.params);
      const body = z
        .object({
          pricingModeOverride: z.enum(["FIXED", "BIDDING"]).nullable(),
          reason: z.string().trim().max(240).optional()
        })
        .safeParse(request.body);

      if (!params.success || !body.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid category pricing mode payload." }
        });
      }

      const [existing] = await db
        .select()
        .from(vehicleCategories)
        .where(
          and(
            eq(vehicleCategories.id, params.data.categoryId),
            eq(vehicleCategories.zoneId, params.data.zoneId)
          )
        )
        .limit(1);

      if (!existing) {
        return reply.code(404).send({
          error: { code: "CATEGORY_NOT_FOUND", message: "Vehicle category not found in this zone." }
        });
      }

      const [updated] = await db
        .update(vehicleCategories)
        .set({
          pricingModeOverride: body.data.pricingModeOverride,
          updatedAt: new Date()
        })
        .where(eq(vehicleCategories.id, existing.id))
        .returning();

      await recordAuditLog(db, {
        actorUserId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: "CATEGORY_PRICING_MODE_UPDATED",
        resourceType: "vehicle_category",
        resourceId: existing.id,
        beforeState: { pricingModeOverride: existing.pricingModeOverride },
        afterState: {
          pricingModeOverride: updated!.pricingModeOverride,
          ...(body.data.reason ? { reason: body.data.reason } : {})
        },
        ipAddress: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null
      });

      clearZoneCellCache();
      return reply.code(200).send({ category: updated });
    }
  );
}

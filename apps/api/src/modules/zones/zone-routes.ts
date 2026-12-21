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
  pricingMode: z.enum(PRICING_MODES)
});

export interface ZoneRoutesDeps {
  db: RyvvDatabase;
  guards: ReturnType<typeof createAuthGuards>;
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
    const [zone] = await db
      .select({
        id: serviceZones.id,
        slug: serviceZones.slug,
        name: serviceZones.name,
        stateCode: serviceZones.stateCode,
        currency: serviceZones.currency,
        pricingMode: serviceZones.pricingMode,
        stateLevyKobo: serviceZones.stateLevyKobo,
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
        afterState: { pricingMode: body.data.pricingMode },
        ipAddress: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null
      });

      return reply.code(200).send({ zone: updated });
    }
  );
}

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  and,
  desc,
  driverDocuments,
  driverProfiles,
  eq,
  inArray,
  ledgerAccounts,
  serviceZones,
  users,
  vehicleCategories,
  vehicles,
  type RyvvDatabase
} from "@ryvv/db";
import {
  driverLocationPingSchema,
  driverOnboardingSchema,
  presignDocumentUploadSchema,
  reviewDriverDocumentSchema,
  setDriverAvailabilitySchema,
  submitDriverDocumentSchema,
  updateDriverStatusSchema
} from "@ryvv/shared";
import { recordAuditLog } from "../audit/audit-service.js";
import type { GeoMatchingService } from "../geo/geo-service.js";
import type { createAuthGuards } from "../identity/auth-guard.js";
import { sweepExpiredDriverDocuments } from "./expiry-worker.js";
import type { R2StorageService } from "./storage-service.js";

export interface DriverRoutesDeps {
  db: RyvvDatabase;
  geoService: GeoMatchingService;
  storageService: R2StorageService;
  guards: ReturnType<typeof createAuthGuards>;
}

function csvEscape(value: string | number | null | undefined): string {
  const str = value == null ? "" : String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function registerDriverRoutes(app: FastifyInstance, deps: DriverRoutesDeps): void {
  const { db, geoService, storageService, guards } = deps;

  /**
   * POST /v1/drivers/onboarding
   * Creates driver profile, primary vehicle, and double-entry ledger accounts for Lagos/Abuja.
   */
  app.post(
    "/v1/drivers/onboarding",
    { preHandler: [guards.requireRoles("DRIVER", "ADMIN")] },
    async (request, reply) => {
      const parsed = driverOnboardingSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
        });
      }

      const userId = request.authUser!.sub;
      const { zoneSlug, vehicleCategoryCode, vehicle } = parsed.data;

      const [zone] = await db
        .select()
        .from(serviceZones)
        .where(and(eq(serviceZones.slug, zoneSlug), eq(serviceZones.isActive, true)))
        .limit(1);

      if (!zone) {
        return reply.code(404).send({
          error: { code: "ZONE_NOT_FOUND", message: `Service zone '${zoneSlug}' not found.` }
        });
      }

      // Lagos regulatory check: flag engine capacity below 1300cc
      if (zone.slug === "lagos" && vehicle.engineCc !== undefined && vehicle.engineCc < 1300) {
        return reply.code(400).send({
          error: {
            code: "LAGOS_ENGINE_CC_REQUIREMENT",
            message: "Lagos e-hailing guidelines require vehicle engine capacity of at least 1300cc."
          }
        });
      }

      const [category] = await db
        .select()
        .from(vehicleCategories)
        .where(
          and(
            eq(vehicleCategories.zoneId, zone.id),
            eq(vehicleCategories.code, vehicleCategoryCode.toUpperCase()),
            eq(vehicleCategories.isActive, true)
          )
        )
        .limit(1);

      if (!category) {
        return reply.code(404).send({
          error: {
            code: "CATEGORY_NOT_FOUND",
            message: `Vehicle category '${vehicleCategoryCode}' not found in ${zone.name}.`
          }
        });
      }

      const [existingProfile] = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, userId))
        .limit(1);

      if (existingProfile) {
        return reply.code(409).send({
          error: { code: "DRIVER_ALREADY_ONBOARDED", message: "Driver profile already exists." }
        });
      }

      const [profile] = await db
        .insert(driverProfiles)
        .values({
          userId,
          zoneId: zone.id,
          status: "PENDING_KYC"
        })
        .returning();

      const [createdVehicle] = await db
        .insert(vehicles)
        .values({
          driverId: profile!.id,
          categoryId: category.id,
          make: vehicle.make,
          model: vehicle.model,
          year: vehicle.year,
          color: vehicle.color,
          plateNumber: vehicle.plateNumber,
          engineCc: vehicle.engineCc ?? null,
          isPrimary: true
        })
        .returning();

      // Auto-provision double-entry accounts for driver earnings & cash commission liability
      await db
        .insert(ledgerAccounts)
        .values([
          {
            ownerUserId: userId,
            code: `DRV_EARNINGS_${userId}`,
            accountType: "DRIVER_EARNINGS",
            currency: zone.currency,
            balanceKobo: 0
          },
          {
            ownerUserId: userId,
            code: `DRV_COMMISSION_DUE_${userId}`,
            accountType: "DRIVER_COMMISSION_DUE",
            currency: zone.currency,
            balanceKobo: 0
          }
        ])
        .onConflictDoNothing({ target: ledgerAccounts.code });

      await recordAuditLog(db, {
        actorUserId: userId,
        actorRole: request.authUser!.role,
        action: "DRIVER_ONBOARDING_STARTED",
        resourceType: "driver_profile",
        resourceId: profile!.id,
        afterState: { zoneSlug: zone.slug, plateNumber: vehicle.plateNumber },
        ipAddress: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null
      });

      return reply.code(201).send({
        driver: profile,
        vehicle: createdVehicle,
        requiredKycDocs: zone.requiredKycDocs
      });
    }
  );

  /** POST /v1/drivers/documents/presign — Issues Cloudflare R2 SigV4 upload URL */
  app.post(
    "/v1/drivers/documents/presign",
    { preHandler: [guards.requireRoles("DRIVER", "ADMIN")] },
    async (request, reply) => {
      const parsed = presignDocumentUploadSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
        });
      }

      const [profile] = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, request.authUser!.sub))
        .limit(1);

      if (!profile) {
        return reply.code(404).send({
          error: { code: "DRIVER_PROFILE_NOT_FOUND", message: "Complete driver onboarding first." }
        });
      }

      const presigned = storageService.createKycPresignedUpload({
        driverId: profile.id,
        docType: parsed.data.docType,
        contentType: parsed.data.contentType
      });

      return reply.code(200).send(presigned);
    }
  );

  /** POST /v1/drivers/documents — Records uploaded KYC document & advances to UNDER_REVIEW */
  app.post(
    "/v1/drivers/documents",
    { preHandler: [guards.requireRoles("DRIVER", "ADMIN")] },
    async (request, reply) => {
      const parsed = submitDriverDocumentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
        });
      }

      const [profile] = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, request.authUser!.sub))
        .limit(1);

      if (!profile) {
        return reply.code(404).send({
          error: { code: "DRIVER_PROFILE_NOT_FOUND", message: "Complete driver onboarding first." }
        });
      }

      const [doc] = await db
        .insert(driverDocuments)
        .values({
          driverId: profile.id,
          docType: parsed.data.docType,
          docNumber: parsed.data.docNumber ?? null,
          storageKey: parsed.data.storageKey,
          status: "PENDING",
          expiresAt: parsed.data.expiresAtIso ? new Date(parsed.data.expiresAtIso) : null
        })
        .returning();

      // Check whether all required city KYC docs are now submitted
      const [zone] = await db
        .select({ requiredKycDocs: serviceZones.requiredKycDocs })
        .from(serviceZones)
        .where(eq(serviceZones.id, profile.zoneId))
        .limit(1);

      const allDocs = await db
        .select({ docType: driverDocuments.docType, status: driverDocuments.status })
        .from(driverDocuments)
        .where(eq(driverDocuments.driverId, profile.id));

      const submittedTypes = new Set(
        allDocs.filter((d) => d.status !== "REJECTED" && d.status !== "EXPIRED").map((d) => d.docType)
      );
      const requiredDocs = zone?.requiredKycDocs ?? [];
      const missingDocs = requiredDocs.filter((reqDoc) => !submittedTypes.has(reqDoc));

      let driverStatus = profile.status;
      if (
        missingDocs.length === 0 &&
        (profile.status === "PENDING_KYC" || profile.status === "DOCS_EXPIRED")
      ) {
        driverStatus = "UNDER_REVIEW";
        await db
          .update(driverProfiles)
          .set({ status: "UNDER_REVIEW", updatedAt: new Date() })
          .where(eq(driverProfiles.id, profile.id));
      }

      return reply.code(201).send({
        document: doc,
        driverStatus,
        missingRequiredDocs: missingDocs
      });
    }
  );

  /** GET /v1/drivers/me — Driver profile, vehicles & dynamic city KYC completion checklist */
  app.get(
    "/v1/drivers/me",
    { preHandler: [guards.requireRoles("DRIVER", "ADMIN")] },
    async (request, reply) => {
      const [profile] = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, request.authUser!.sub))
        .limit(1);

      if (!profile) {
        return reply.code(404).send({
          error: { code: "DRIVER_PROFILE_NOT_FOUND", message: "Driver profile not found." }
        });
      }

      const [zone] = await db
        .select({
          id: serviceZones.id,
          slug: serviceZones.slug,
          name: serviceZones.name,
          requiredKycDocs: serviceZones.requiredKycDocs,
          driverDebtCeilingKobo: serviceZones.driverDebtCeilingKobo
        })
        .from(serviceZones)
        .where(eq(serviceZones.id, profile.zoneId))
        .limit(1);

      const driverVehicles = await db
        .select()
        .from(vehicles)
        .where(eq(vehicles.driverId, profile.id));

      const docs = await db
        .select()
        .from(driverDocuments)
        .where(eq(driverDocuments.driverId, profile.id))
        .orderBy(desc(driverDocuments.createdAt));

      const checklist = (zone?.requiredKycDocs ?? []).map((docType) => {
        const latest = docs.find((d) => d.docType === docType);
        return {
          docType,
          status: latest?.status ?? "MISSING",
          expiresAt: latest?.expiresAt ?? null
        };
      });

      return reply.code(200).send({
        driver: profile,
        zone,
        vehicles: driverVehicles,
        kycChecklist: checklist
      });
    }
  );

  /**
   * PATCH /v1/drivers/availability
   * Strictly enforces APPROVED status + commission debt ceiling before allowing online dispatch.
   */
  app.patch(
    "/v1/drivers/availability",
    { preHandler: [guards.requireRoles("DRIVER", "ADMIN")] },
    async (request, reply) => {
      const parsed = setDriverAvailabilitySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
        });
      }

      const userId = request.authUser!.sub;
      const [profile] = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, userId))
        .limit(1);

      if (!profile) {
        return reply.code(404).send({
          error: { code: "DRIVER_PROFILE_NOT_FOUND", message: "Driver profile not found." }
        });
      }

      const [primaryVehicle] = await db
        .select()
        .from(vehicles)
        .where(and(eq(vehicles.driverId, profile.id), eq(vehicles.isPrimary, true)))
        .limit(1);

      if (!parsed.data.online) {
        await db
          .update(driverProfiles)
          .set({ isOnline: false, lastSeenAt: new Date(), updatedAt: new Date() })
          .where(eq(driverProfiles.id, profile.id));

        await geoService.removeDriver(profile.id, profile.zoneId, primaryVehicle?.categoryId);
        return reply.code(200).send({ online: false });
      }

      if (profile.status !== "APPROVED") {
        return reply.code(403).send({
          error: {
            code: "DRIVER_NOT_APPROVED",
            message: `Driver cannot go online while status is ${profile.status}.`
          }
        });
      }

      if (!primaryVehicle) {
        return reply.code(400).send({
          error: { code: "NO_PRIMARY_VEHICLE", message: "No primary vehicle registered." }
        });
      }

      // Enforce cash commission debt ceiling
      const [zone] = await db
        .select({ driverDebtCeilingKobo: serviceZones.driverDebtCeilingKobo })
        .from(serviceZones)
        .where(eq(serviceZones.id, profile.zoneId))
        .limit(1);

      const [commissionDueAccount] = await db
        .select({ balanceKobo: ledgerAccounts.balanceKobo })
        .from(ledgerAccounts)
        .where(eq(ledgerAccounts.code, `DRV_COMMISSION_DUE_${userId}`))
        .limit(1);

      const ceiling = zone?.driverDebtCeilingKobo ?? 1_000_000;
      const owedKobo = Math.max(0, -(commissionDueAccount?.balanceKobo ?? 0));
      if (owedKobo >= ceiling) {
        return reply.code(403).send({
          error: {
            code: "COMMISSION_DEBT_LIMIT_REACHED",
            message: "Please settle outstanding cash-trip commission via Paystack to go online."
          }
        });
      }

      const now = new Date();
      await db
        .update(driverProfiles)
        .set({ isOnline: true, lastSeenAt: now, updatedAt: now })
        .where(eq(driverProfiles.id, profile.id));

      if (parsed.data.lat !== undefined && parsed.data.lng !== undefined) {
        await geoService.updateDriverLocation({
          driverId: profile.id,
          zoneId: profile.zoneId,
          categoryId: primaryVehicle.categoryId,
          lat: parsed.data.lat,
          lng: parsed.data.lng,
          timestampMs: now.getTime(),
          rating: Number(profile.ratingAvg),
          acceptanceRate: Number(profile.acceptanceRate),
          idleSinceMs: now.getTime()
        });
      }

      return reply.code(200).send({ online: true });
    }
  );

  /** POST /v1/drivers/location — REST GPS ping ingestion with anti-spoofing guard */
  app.post(
    "/v1/drivers/location",
    { preHandler: [guards.requireRoles("DRIVER", "ADMIN")] },
    async (request, reply) => {
      const parsed = driverLocationPingSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
        });
      }

      const [profile] = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, request.authUser!.sub))
        .limit(1);

      if (!profile || !profile.isOnline || profile.status !== "APPROVED") {
        return reply.code(403).send({
          error: { code: "DRIVER_NOT_ONLINE", message: "Driver must be approved and online." }
        });
      }

      const [primaryVehicle] = await db
        .select({ categoryId: vehicles.categoryId })
        .from(vehicles)
        .where(and(eq(vehicles.driverId, profile.id), eq(vehicles.isPrimary, true)))
        .limit(1);

      if (!primaryVehicle) {
        return reply.code(400).send({
          error: { code: "NO_PRIMARY_VEHICLE", message: "No primary vehicle registered." }
        });
      }

      const result = await geoService.updateDriverLocation({
        driverId: profile.id,
        zoneId: profile.zoneId,
        categoryId: primaryVehicle.categoryId,
        lat: parsed.data.lat,
        lng: parsed.data.lng,
        heading: parsed.data.heading,
        timestampMs: parsed.data.timestampMs,
        rating: Number(profile.ratingAvg),
        acceptanceRate: Number(profile.acceptanceRate)
      });

      if (result.spoofFlagged) {
        await recordAuditLog(db, {
          actorUserId: request.authUser!.sub,
          actorRole: request.authUser!.role,
          action: "DRIVER_GPS_SPOOF_FLAGGED",
          resourceType: "driver_profile",
          resourceId: profile.id,
          afterState: {
            speedKmh: Math.round(result.speedKmh),
            distanceMeters: Math.round(result.distanceMeters)
          }
        });
        return reply.code(422).send({
          error: {
            code: "IMPLAUSIBLE_GPS_MOVEMENT",
            message: "Location ping rejected due to implausible travel velocity."
          },
          metrics: result
        });
      }

      return reply.code(200).send({ accepted: true });
    }
  );

  // ============================================================================
  // ADMIN & OPS ROUTES (KYC Review, Approvals, Expiry Sweep, Regulatory Exports)
  // ============================================================================

  /** GET /v1/admin/drivers — Filterable KYC & driver operations queue */
  app.get(
    "/v1/admin/drivers",
    { preHandler: [guards.requireRoles("ADMIN", "OPS")] },
    async (request) => {
      const query = z
        .object({
          status: z.string().optional(),
          zoneId: z.string().uuid().optional(),
          limit: z.coerce.number().int().min(1).max(100).default(50)
        })
        .parse(request.query);

      const filters = [];
      if (query.status) {
        filters.push(eq(driverProfiles.status, query.status as never));
      }
      if (query.zoneId) {
        filters.push(eq(driverProfiles.zoneId, query.zoneId));
      }

      const rows = await db
        .select({
          driverId: driverProfiles.id,
          userId: driverProfiles.userId,
          zoneId: driverProfiles.zoneId,
          status: driverProfiles.status,
          isOnline: driverProfiles.isOnline,
          ratingAvg: driverProfiles.ratingAvg,
          completedTripsCount: driverProfiles.completedTripsCount,
          loyaltyCommissionBps: driverProfiles.loyaltyCommissionBps,
          loyaltyLabel: driverProfiles.loyaltyLabel,
          fullName: users.fullName,
          phoneE164: users.phoneE164,
          email: users.email,
          createdAt: driverProfiles.createdAt
        })
        .from(driverProfiles)
        .innerJoin(users, eq(driverProfiles.userId, users.id))
        .where(filters.length > 0 ? and(...filters) : undefined)
        .orderBy(desc(driverProfiles.createdAt))
        .limit(query.limit);

      return { drivers: rows };
    }
  );

  /** PATCH /v1/admin/drivers/:driverId/documents/:docId/review */
  app.patch(
    "/v1/admin/drivers/:driverId/documents/:docId/review",
    { preHandler: [guards.requireRoles("ADMIN", "OPS")] },
    async (request, reply) => {
      const params = z
        .object({ driverId: z.string().uuid(), docId: z.string().uuid() })
        .safeParse(request.params);
      const body = reviewDriverDocumentSchema.safeParse(request.body);

      if (!params.success || !body.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid driver/document review input." }
        });
      }

      const [existing] = await db
        .select()
        .from(driverDocuments)
        .where(
          and(
            eq(driverDocuments.id, params.data.docId),
            eq(driverDocuments.driverId, params.data.driverId)
          )
        )
        .limit(1);

      if (!existing) {
        return reply.code(404).send({
          error: { code: "DOCUMENT_NOT_FOUND", message: "Driver document not found." }
        });
      }

      const now = new Date();
      const [updated] = await db
        .update(driverDocuments)
        .set({
          status: body.data.decision,
          rejectionReason:
            body.data.decision === "REJECTED" ? (body.data.rejectionReason ?? "Rejected") : null,
          reviewedByUserId: request.authUser!.sub,
          reviewedAt: now,
          updatedAt: now
        })
        .where(eq(driverDocuments.id, existing.id))
        .returning();

      await recordAuditLog(db, {
        actorUserId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: "DRIVER_DOCUMENT_REVIEWED",
        resourceType: "driver_document",
        resourceId: existing.id,
        beforeState: { status: existing.status },
        afterState: { status: body.data.decision, docType: existing.docType },
        ipAddress: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null
      });

      return reply.code(200).send({ document: updated });
    }
  );

  /** PATCH /v1/admin/drivers/:driverId/status — Approve, suspend, or reject a driver */
  app.patch(
    "/v1/admin/drivers/:driverId/status",
    { preHandler: [guards.requireRoles("ADMIN", "OPS")] },
    async (request, reply) => {
      const params = z.object({ driverId: z.string().uuid() }).safeParse(request.params);
      const body = updateDriverStatusSchema.safeParse(request.body);

      if (!params.success || !body.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid driver status payload." }
        });
      }

      const [existing] = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.id, params.data.driverId))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({
          error: { code: "DRIVER_NOT_FOUND", message: "Driver not found." }
        });
      }

      if (body.data.status === "APPROVED") {
        const [zone] = await db
          .select({ requiredKycDocs: serviceZones.requiredKycDocs })
          .from(serviceZones)
          .where(eq(serviceZones.id, existing.zoneId))
          .limit(1);

        const docs = await db
          .select()
          .from(driverDocuments)
          .where(eq(driverDocuments.driverId, existing.id));

        const nowMs = Date.now();
        const validApprovedTypes = new Set(
          docs
            .filter(
              (d) =>
                d.status === "APPROVED" && (!d.expiresAt || d.expiresAt.getTime() > nowMs)
            )
            .map((d) => d.docType)
        );

        const missingApproved = (zone?.requiredKycDocs ?? []).filter(
          (reqDoc) => !validApprovedTypes.has(reqDoc)
        );
        if (missingApproved.length > 0) {
          return reply.code(400).send({
            error: {
              code: "INCOMPLETE_KYC_APPROVAL",
              message: "Cannot approve driver until all required city KYC documents are approved.",
              missingApprovedDocs: missingApproved
            }
          });
        }
      }

      const now = new Date();
      const forceOffline = body.data.status !== "APPROVED";
      const [updated] = await db
        .update(driverProfiles)
        .set({
          status: body.data.status,
          isOnline: forceOffline ? false : existing.isOnline,
          approvedByUserId:
            body.data.status === "APPROVED" ? request.authUser!.sub : existing.approvedByUserId,
          approvedAt: body.data.status === "APPROVED" ? now : existing.approvedAt,
          suspensionReason: forceOffline ? (body.data.reason ?? null) : null,
          updatedAt: now
        })
        .where(eq(driverProfiles.id, existing.id))
        .returning();

      if (forceOffline) {
        const [primaryVehicle] = await db
          .select({ categoryId: vehicles.categoryId })
          .from(vehicles)
          .where(and(eq(vehicles.driverId, existing.id), eq(vehicles.isPrimary, true)))
          .limit(1);
        await geoService.removeDriver(existing.id, existing.zoneId, primaryVehicle?.categoryId);
      }

      await recordAuditLog(db, {
        actorUserId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: "DRIVER_STATUS_UPDATED",
        resourceType: "driver_profile",
        resourceId: existing.id,
        beforeState: { status: existing.status },
        afterState: { status: body.data.status, reason: body.data.reason ?? null },
        ipAddress: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null
      });

      return reply.code(200).send({ driver: updated });
    }
  );

  /**
   * PATCH /v1/admin/drivers/:driverId/loyalty-commission
   * Assigns or clears a reduced loyalty commission incentive for high-performing drivers (audit logged).
   */
  app.patch(
    "/v1/admin/drivers/:driverId/loyalty-commission",
    { preHandler: [guards.requireRoles("ADMIN", "FINANCE")] },
    async (request, reply) => {
      const params = z.object({ driverId: z.string().uuid() }).safeParse(request.params);
      const body = z
        .object({
          loyaltyCommissionBps: z.number().int().min(0).max(5_000).nullable(),
          loyaltyLabel: z.string().trim().max(80).nullable().optional(),
          reason: z.string().trim().max(240).optional()
        })
        .safeParse(request.body);

      if (!params.success || !body.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid driver loyalty commission payload." }
        });
      }

      const [existing] = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.id, params.data.driverId))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({
          error: { code: "DRIVER_NOT_FOUND", message: "Driver not found." }
        });
      }

      const nextBps = body.data.loyaltyCommissionBps;
      const nextLabel =
        nextBps === null ? null : (body.data.loyaltyLabel ?? existing.loyaltyLabel ?? "High-performing driver loyalty");

      const [updated] = await db
        .update(driverProfiles)
        .set({
          loyaltyCommissionBps: nextBps,
          loyaltyLabel: nextLabel,
          updatedAt: new Date()
        })
        .where(eq(driverProfiles.id, existing.id))
        .returning();

      await recordAuditLog(db, {
        actorUserId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: "DRIVER_LOYALTY_COMMISSION_UPDATED",
        resourceType: "driver_profile",
        resourceId: existing.id,
        beforeState: {
          loyaltyCommissionBps: existing.loyaltyCommissionBps,
          loyaltyLabel: existing.loyaltyLabel
        },
        afterState: {
          loyaltyCommissionBps: updated!.loyaltyCommissionBps,
          loyaltyLabel: updated!.loyaltyLabel,
          ...(body.data.reason ? { reason: body.data.reason } : {})
        },
        ipAddress: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null
      });

      return reply.code(200).send({
        driver: updated,
        note: "Applies to new rides only; previously completed trips remain unchanged."
      });
    }
  );

  /** POST /v1/admin/drivers/sweep-expired — Sweeps expired KYC docs & auto-suspends drivers */
  app.post(
    "/v1/admin/drivers/sweep-expired",
    { preHandler: [guards.requireRoles("ADMIN", "OPS")] },
    async () => {
      return sweepExpiredDriverDocuments(db, geoService);
    }
  );

  /**
   * GET /v1/admin/drivers/export?zoneId=...&format=csv|json
   * Lagos / Abuja Regulatory Compliance Driver Registry Export.
   */
  app.get(
    "/v1/admin/drivers/export",
    { preHandler: [guards.requireRoles("ADMIN", "OPS")] },
    async (request, reply) => {
      const query = z
        .object({
          zoneId: z.string().uuid().optional(),
          format: z.enum(["json", "csv"]).default("json")
        })
        .parse(request.query);

      const conditions = [eq(driverProfiles.status, "APPROVED")];
      if (query.zoneId) {
        conditions.push(eq(driverProfiles.zoneId, query.zoneId));
      }

      const approvedDrivers = await db
        .select({
          driverId: driverProfiles.id,
          fullName: users.fullName,
          phoneE164: users.phoneE164,
          zoneName: serviceZones.name,
          stateCode: serviceZones.stateCode,
          approvedAt: driverProfiles.approvedAt
        })
        .from(driverProfiles)
        .innerJoin(users, eq(driverProfiles.userId, users.id))
        .innerJoin(serviceZones, eq(driverProfiles.zoneId, serviceZones.id))
        .where(and(...conditions));

      const driverIds = approvedDrivers.map((d) => d.driverId);
      const vehicleRows =
        driverIds.length > 0
          ? await db
              .select()
              .from(vehicles)
              .where(and(inArray(vehicles.driverId, driverIds), eq(vehicles.isPrimary, true)))
          : [];
      const docRows =
        driverIds.length > 0
          ? await db
              .select()
              .from(driverDocuments)
              .where(
                and(
                  inArray(driverDocuments.driverId, driverIds),
                  eq(driverDocuments.status, "APPROVED")
                )
              )
          : [];

      const records = approvedDrivers.map((d) => {
        const v = vehicleRows.find((veh) => veh.driverId === d.driverId);
        const docs = docRows.filter((doc) => doc.driverId === d.driverId);
        const ninDoc = docs.find((doc) => doc.docType === "NIN");
        const licenseDoc = docs.find((doc) => doc.docType === "DRIVERS_LICENSE");
        const lasdriDoc = docs.find((doc) => doc.docType === "LASDRI");

        return {
          driverId: d.driverId,
          fullName: d.fullName ?? "",
          phoneE164: d.phoneE164 ?? "",
          zone: d.zoneName,
          stateCode: d.stateCode,
          ninNumber: ninDoc?.docNumber ?? "",
          licenseNumber: licenseDoc?.docNumber ?? "",
          lasdriNumber: lasdriDoc?.docNumber ?? "",
          vehicleMake: v?.make ?? "",
          vehicleModel: v?.model ?? "",
          vehicleYear: v?.year ?? "",
          plateNumber: v?.plateNumber ?? "",
          engineCc: v?.engineCc ?? "",
          approvedAt: d.approvedAt?.toISOString() ?? ""
        };
      });

      await recordAuditLog(db, {
        actorUserId: request.authUser!.sub,
        actorRole: request.authUser!.role,
        action: "REGULATORY_DRIVER_REGISTRY_EXPORTED",
        resourceType: "driver_registry",
        resourceId: query.zoneId ?? "all",
        afterState: { format: query.format, recordCount: records.length },
        ipAddress: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null
      });

      if (query.format === "csv") {
        const headers = [
          "driverId",
          "fullName",
          "phoneE164",
          "zone",
          "stateCode",
          "ninNumber",
          "licenseNumber",
          "lasdriNumber",
          "vehicleMake",
          "vehicleModel",
          "vehicleYear",
          "plateNumber",
          "engineCc",
          "approvedAt"
        ] as const;

        const lines = [
          headers.join(","),
          ...records.map((r) => headers.map((h) => csvEscape(r[h])).join(","))
        ];

        return reply
          .header("Content-Type", "text/csv; charset=utf-8")
          .header("Content-Disposition", 'attachment; filename="ryvv-driver-registry.csv"')
          .code(200)
          .send(lines.join("\n"));
      }

      return reply.code(200).send({ count: records.length, drivers: records });
    }
  );

  /** GET /v1/admin/drivers/:driverId/documents — Secure short-lived R2 previews for KYC review */
  app.get(
    "/v1/admin/drivers/:driverId/documents",
    { preHandler: [guards.requireRoles("ADMIN", "OPS")] },
    async (request, reply) => {
      const params = z.object({ driverId: z.string().uuid() }).safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid driverId." }
        });
      }

      const [driver] = await db
        .select({
          driverId: driverProfiles.id,
          userId: driverProfiles.userId,
          zoneId: driverProfiles.zoneId,
          status: driverProfiles.status,
          fullName: users.fullName,
          phoneE164: users.phoneE164,
          email: users.email
        })
        .from(driverProfiles)
        .innerJoin(users, eq(driverProfiles.userId, users.id))
        .where(eq(driverProfiles.id, params.data.driverId))
        .limit(1);

      if (!driver) {
        return reply.code(404).send({
          error: { code: "DRIVER_NOT_FOUND", message: "Driver profile not found." }
        });
      }

      const [[zone], vehicleRows, docRows] = await Promise.all([
        db
          .select({ name: serviceZones.name, requiredKycDocs: serviceZones.requiredKycDocs })
          .from(serviceZones)
          .where(eq(serviceZones.id, driver.zoneId))
          .limit(1),
        db.select().from(vehicles).where(eq(vehicles.driverId, driver.driverId)),
        db
          .select()
          .from(driverDocuments)
          .where(eq(driverDocuments.driverId, driver.driverId))
      ]);

      const documents = docRows.map((doc) => {
        const signed = storageService.createKycPresignedRead(doc.storageKey, 300);
        return {
          id: doc.id,
          docType: doc.docType,
          docNumber: doc.docNumber,
          status: doc.status,
          storageKey: doc.storageKey,
          viewUrl: signed.viewUrl,
          provider: signed.provider,
          expiresAt: doc.expiresAt?.toISOString() ?? null,
          createdAt: doc.createdAt.toISOString()
        };
      });

      return reply.code(200).send({
        driver,
        zoneName: zone?.name ?? "Lagos Metropolitan",
        requiredKycDocs: zone?.requiredKycDocs ?? [],
        vehicles: vehicleRows,
        documents
      });
    }
  );
}

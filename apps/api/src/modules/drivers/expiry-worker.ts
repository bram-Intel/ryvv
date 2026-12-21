import {
  and,
  driverDocuments,
  driverProfiles,
  eq,
  gt,
  inArray,
  lte,
  vehicles,
  type RyvvDatabase
} from "@ryvv/db";
import { recordAuditLog } from "../audit/audit-service.js";
import type { GeoMatchingService } from "../geo/geo-service.js";

export interface ExpirySweepResult {
  expiredDocumentsCount: number;
  suspendedDriverIds: string[];
  expiringSoonCount: number;
}

/**
 * Regulatory compliance sweeper (critical for Lagos LASDRI, Hackney, Insurance, Roadworthiness).
 * - Marks expired approved documents as EXPIRED
 * - Automatically suspends affected drivers (`DOCS_EXPIRED`, `isOnline = false`)
 * - Immediately evicts them from Redis GEO matching pools
 * - Writes immutable audit logs
 * - Counts upcoming expirations within 14 days for driver push/WhatsApp reminders
 */
export async function sweepExpiredDriverDocuments(
  db: RyvvDatabase,
  geoService: GeoMatchingService,
  now: Date = new Date()
): Promise<ExpirySweepResult> {
  const expiredDocs = await db
    .select({
      docId: driverDocuments.id,
      driverId: driverDocuments.driverId,
      docType: driverDocuments.docType
    })
    .from(driverDocuments)
    .where(
      and(
        eq(driverDocuments.status, "APPROVED"),
        lte(driverDocuments.expiresAt, now)
      )
    );

  const expiredDocIds = expiredDocs.map((d) => d.docId);
  const affectedDriverIds = Array.from(new Set(expiredDocs.map((d) => d.driverId)));

  if (expiredDocIds.length > 0) {
    await db
      .update(driverDocuments)
      .set({ status: "EXPIRED", updatedAt: now })
      .where(inArray(driverDocuments.id, expiredDocIds));
  }

  const suspendedDriverIds: string[] = [];

  if (affectedDriverIds.length > 0) {
    const affectedDrivers = await db
      .select({
        id: driverProfiles.id,
        zoneId: driverProfiles.zoneId,
        status: driverProfiles.status
      })
      .from(driverProfiles)
      .where(inArray(driverProfiles.id, affectedDriverIds));

    for (const driver of affectedDrivers) {
      if (driver.status !== "APPROVED" && driver.status !== "UNDER_REVIEW") continue;

      await db
        .update(driverProfiles)
        .set({
          status: "DOCS_EXPIRED",
          isOnline: false,
          suspensionReason: "One or more mandatory regulatory documents expired.",
          updatedAt: now
        })
        .where(eq(driverProfiles.id, driver.id));

      const [primaryVehicle] = await db
        .select({ categoryId: vehicles.categoryId })
        .from(vehicles)
        .where(and(eq(vehicles.driverId, driver.id), eq(vehicles.isPrimary, true)))
        .limit(1);

      await geoService.removeDriver(driver.id, driver.zoneId, primaryVehicle?.categoryId);

      await recordAuditLog(db, {
        actorUserId: null,
        actorRole: null,
        action: "DRIVER_AUTO_SUSPENDED_DOC_EXPIRED",
        resourceType: "driver_profile",
        resourceId: driver.id,
        beforeState: { status: driver.status },
        afterState: { status: "DOCS_EXPIRED" }
      });

      suspendedDriverIds.push(driver.id);
    }
  }

  const warningHorizon = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1_000);
  const expiringSoon = await db
    .select({ id: driverDocuments.id })
    .from(driverDocuments)
    .where(
      and(
        eq(driverDocuments.status, "APPROVED"),
        gt(driverDocuments.expiresAt, now),
        lte(driverDocuments.expiresAt, warningHorizon)
      )
    );

  return {
    expiredDocumentsCount: expiredDocIds.length,
    suspendedDriverIds,
    expiringSoonCount: expiringSoon.length
  };
}

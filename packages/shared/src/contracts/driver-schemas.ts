import { z } from "zod";
import { DRIVER_STATUSES } from "../constants/enums.js";

export const ALLOWED_KYC_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf"
] as const;

export const driverOnboardingSchema = z.object({
  zoneSlug: z.enum(["lagos", "abuja"]).or(z.string().min(2).max(64)),
  vehicleCategoryCode: z.string().min(2).max(32).default("ECONOMY"),
  vehicle: z.object({
    make: z.string().min(2).max(64),
    model: z.string().min(1).max(64),
    year: z.number().int().min(1995).max(2030),
    color: z.string().min(2).max(32),
    plateNumber: z
      .string()
      .min(4)
      .max(24)
      .transform((v) => v.trim().toUpperCase()),
    engineCc: z.number().int().min(600).max(8000).optional()
  })
});

export type DriverOnboardingInput = z.infer<typeof driverOnboardingSchema>;

export const presignDocumentUploadSchema = z.object({
  docType: z.string().min(2).max(64).transform((v) => v.trim().toUpperCase()),
  contentType: z.enum(ALLOWED_KYC_MIME_TYPES),
  fileSizeBytes: z.number().int().min(1).max(10 * 1024 * 1024) // 10 MB max
});

export type PresignDocumentUploadInput = z.infer<typeof presignDocumentUploadSchema>;

export const submitDriverDocumentSchema = z.object({
  docType: z.string().min(2).max(64).transform((v) => v.trim().toUpperCase()),
  docNumber: z.string().min(2).max(120).optional(),
  storageKey: z.string().min(5).max(512),
  expiresAtIso: z.string().datetime().optional()
});

export type SubmitDriverDocumentInput = z.infer<typeof submitDriverDocumentSchema>;

export const reviewDriverDocumentSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  rejectionReason: z.string().max(300).optional()
});

export type ReviewDriverDocumentInput = z.infer<typeof reviewDriverDocumentSchema>;

export const updateDriverStatusSchema = z.object({
  status: z.enum(DRIVER_STATUSES),
  reason: z.string().max(300).optional()
});

export type UpdateDriverStatusInput = z.infer<typeof updateDriverStatusSchema>;

export const setDriverAvailabilitySchema = z.object({
  online: z.boolean(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional()
});

export type SetDriverAvailabilityInput = z.infer<typeof setDriverAvailabilitySchema>;

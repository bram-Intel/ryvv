import { z } from "zod";
import { OTP_CHANNELS, OTP_PURPOSES, USER_ROLES } from "../constants/enums.js";

/** Normalizes Nigerian & international phone numbers to strict E.164 (e.g. +2348012345678). */
export function normalizePhoneE164(raw: string): string {
  const cleaned = raw.replace(/[\s\-()]/g, "");
  if (/^\+234\d{10}$/.test(cleaned)) return cleaned;
  if (/^234\d{10}$/.test(cleaned)) return `+${cleaned}`;
  if (/^0[789][01]\d{8}$/.test(cleaned)) return `+234${cleaned.slice(1)}`;
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) return cleaned;
  throw new Error("Invalid phone number format. Expected Nigerian or E.164 phone number.");
}

export const requestOtpSchema = z
  .object({
    channel: z.enum(OTP_CHANNELS).default("WHATSAPP"),
    purpose: z.enum(OTP_PURPOSES).default("LOGIN"),
    phone: z.string().min(10).max(20).optional(),
    email: z.string().email().max(255).optional()
  })
  .superRefine((data, ctx) => {
    if (data.channel === "EMAIL") {
      if (!data.email) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["email"],
          message: "Email is required when channel is EMAIL."
        });
      }
    } else if (!data.phone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["phone"],
        message: "Phone number is required for WHATSAPP or SMS OTP."
      });
    }
  });

export type RequestOtpInput = z.infer<typeof requestOtpSchema>;

export const verifyOtpSchema = z
  .object({
    channel: z.enum(OTP_CHANNELS).default("WHATSAPP"),
    purpose: z.enum(OTP_PURPOSES).default("LOGIN"),
    phone: z.string().min(10).max(20).optional(),
    email: z.string().email().max(255).optional(),
    code: z.string().regex(/^\d{6}$/, "OTP code must be exactly 6 digits."),
    fullName: z.string().min(2).max(120).optional(),
    intendedRole: z.enum(["RIDER", "DRIVER"]).default("RIDER"),
    deviceInfo: z.string().max(255).optional()
  })
  .superRefine((data, ctx) => {
    if (data.channel === "EMAIL" && !data.email) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["email"], message: "Email is required." });
    }
    if (data.channel !== "EMAIL" && !data.phone) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["phone"], message: "Phone is required." });
    }
  });

export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(20)
});

export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

export const googleOAuthSchema = z.object({
  idToken: z.string().min(20).max(4096),
  intendedRole: z.enum(["RIDER", "DRIVER"]).default("RIDER"),
  deviceInfo: z.string().max(255).optional()
});

export type GoogleOAuthInput = z.infer<typeof googleOAuthSchema>;

export const authUserSummarySchema = z.object({
  id: z.string().uuid(),
  role: z.enum(USER_ROLES),
  phoneE164: z.string().nullable(),
  email: z.string().nullable(),
  fullName: z.string().nullable(),
  phoneVerified: z.boolean(),
  emailVerified: z.boolean()
});

export type AuthUserSummary = z.infer<typeof authUserSummarySchema>;

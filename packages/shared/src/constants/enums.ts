export const SERVICE_TYPES = ["RIDE", "DELIVERY", "FLIGHTS", "LOGISTICS"] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];

/**
 * Admin-toggleable per Service Zone & Vehicle Category:
 * - FIXED: Bolt/Uber style distance + traffic-adjusted time estimate
 * - BIDDING: inDrive style rider proposal + driver counter-offers
 * - HYBRID: Zone allows categories to specify either FIXED or BIDDING individually
 */
export const PRICING_MODES = ["FIXED", "BIDDING", "HYBRID"] as const;
export type PricingMode = (typeof PRICING_MODES)[number];
export type ResolvedTripPricingMode = "FIXED" | "BIDDING";

export const USER_ROLES = ["RIDER", "DRIVER", "ADMIN", "OPS", "FINANCE"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const OTP_CHANNELS = ["WHATSAPP", "SMS", "EMAIL"] as const;
export type OtpChannel = (typeof OTP_CHANNELS)[number];

export const OTP_PURPOSES = ["LOGIN", "VERIFY_PHONE", "VERIFY_EMAIL", "DELETE_ACCOUNT"] as const;
export type OtpPurpose = (typeof OTP_PURPOSES)[number];

export const PAYMENT_METHODS = ["CASH", "CARD", "BANK_TRANSFER", "WALLET"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const DRIVER_STATUSES = [
  "PENDING_KYC",
  "UNDER_REVIEW",
  "APPROVED",
  "DOCS_EXPIRED",
  "SUSPENDED",
  "REJECTED"
] as const;
export type DriverStatus = (typeof DRIVER_STATUSES)[number];

export const OFFER_STATUSES = [
  "PENDING",
  "ACCEPTED",
  "REJECTED",
  "EXPIRED",
  "WITHDRAWN"
] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

export const CURRENCY_CODES = ["NGN"] as const;
export type CurrencyCode = (typeof CURRENCY_CODES)[number];

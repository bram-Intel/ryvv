import { pgEnum } from "drizzle-orm/pg-core";
import {
  DRIVER_STATUSES,
  OFFER_STATUSES,
  OTP_CHANNELS,
  OTP_PURPOSES,
  PAYMENT_METHODS,
  PRICING_MODES,
  SERVICE_TYPES,
  TRIP_STATUSES,
  USER_ROLES
} from "@ryvv/shared";

export const userRoleEnum = pgEnum("user_role", USER_ROLES);
export const otpChannelEnum = pgEnum("otp_channel", OTP_CHANNELS);
export const otpPurposeEnum = pgEnum("otp_purpose", OTP_PURPOSES);
export const serviceTypeEnum = pgEnum("service_type", SERVICE_TYPES);
export const pricingModeEnum = pgEnum("pricing_mode", PRICING_MODES);
export const resolvedPricingModeEnum = pgEnum("resolved_pricing_mode", ["FIXED", "BIDDING"]);
export const paymentMethodEnum = pgEnum("payment_method", PAYMENT_METHODS);
export const driverStatusEnum = pgEnum("driver_status", DRIVER_STATUSES);
export const documentStatusEnum = pgEnum("document_status", [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "EXPIRED"
]);
export const tripStatusEnum = pgEnum("trip_status", TRIP_STATUSES);
export const offerStatusEnum = pgEnum("offer_status", OFFER_STATUSES);
export const ledgerAccountTypeEnum = pgEnum("ledger_account_type", [
  "USER_WALLET",
  "DRIVER_EARNINGS",
  "DRIVER_COMMISSION_DUE",
  "PLATFORM_REVENUE",
  "STATE_LEVY_PAYABLE",
  "PAYSTACK_CLEARING",
  "CASH_CLEARING",
  "TRIP_ESCROW"
]);
export const paymentProviderEnum = pgEnum("payment_provider", ["PAYSTACK", "FLUTTERWAVE"]);
export const paymentPurposeEnum = pgEnum("payment_purpose", [
  "RIDER_WALLET_TOPUP",
  "DRIVER_COMMISSION_SETTLEMENT",
  "TRIP_PAYMENT"
]);
export const paymentTxStatusEnum = pgEnum("payment_tx_status", ["PENDING", "SUCCEEDED", "FAILED"]);
export const incidentSeverityEnum = pgEnum("incident_severity", [
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL_SOS"
]);
export const incidentStatusEnum = pgEnum("incident_status", [
  "OPEN",
  "INVESTIGATING",
  "RESOLVED",
  "DISMISSED"
]);

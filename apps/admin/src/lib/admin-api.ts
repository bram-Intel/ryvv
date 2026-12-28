import type { DriverStatus, OtpChannel, PricingMode, UserRole } from "@ryvv/shared";

export interface AdminSession {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    role: UserRole;
    email: string | null;
    phoneE164: string | null;
    fullName: string | null;
  };
}

export interface SystemHealth {
  status: string;
  checks?: { postgres: string; redis: string };
}

export interface FinanceSummary {
  invariantBalanced: boolean;
  globalNetSumKobo: number;
  totalAccounts: number;
  platformRevenueKobo: number;
  stateLevyPayableKobo: number;
  tripEscrowHeldKobo: number;
  paystackClearingKobo: number;
}

export interface AdminVehicleCategory {
  id: string;
  code: string;
  name: string;
  baseFareKobo: number;
  perKmKobo: number;
  perMinuteKobo: number;
  minFareKobo: number;
  commissionBps: number;
  promoCommissionBps?: number | null;
  promoLabel?: string | null;
  promoStartsAt?: string | null;
  promoEndsAt?: string | null;
  minBidRatioBps: number;
}

export interface AdminZone {
  id: string;
  slug: string;
  name: string;
  stateCode: string;
  currency: string;
  pricingMode: PricingMode;
  stateLevyKobo: number;
  digitalBookingFeeKobo?: number;
  requiredKycDocs: string[];
  categories: AdminVehicleCategory[];
}

export interface AdminDriverRow {
  driverId: string;
  userId: string;
  zoneId: string;
  status: DriverStatus;
  isOnline: boolean;
  ratingAvg: string;
  completedTripsCount: number;
  loyaltyCommissionBps?: number | null;
  loyaltyLabel?: string | null;
  fullName: string | null;
  phoneE164: string | null;
  email: string | null;
  createdAt: string;
}

export interface SweepResult {
  expiredDocumentsCount: number;
  suspendedDriverIds: string[];
  expiringSoonCount: number;
}

export interface OpsOverviewResponse {
  kpis: {
    totalTrips: number;
    activeTripsCount: number;
    completedTripsCount: number;
    cancelledTripsCount: number;
    completionRatePct: number;
    totalGmvKobo: number;
    onlineDriversCount: number;
    openSosCount: number;
  };
  recentTrips: Array<{
    id: string;
    status: string;
    pricingMode: string;
    paymentMethod: string;
    pickupAddress: string;
    dropoffAddress: string;
    fareKobo: number;
    platformCommissionKobo: number;
    cancellationReason: string | null;
    riderName: string;
    driverName: string | null;
    plateNumber: string | null;
    isActive: boolean;
    createdAt: string;
  }>;
  incidents: Array<{
    id: string;
    tripId: string | null;
    severity: string;
    category: string;
    description: string;
    lat: number | null;
    lng: number | null;
    status: string;
    reporterName: string;
    createdAt: string;
  }>;
}

export interface AdminDriverDocumentsResponse {
  driver: {
    driverId: string;
    userId: string;
    zoneId: string;
    status: DriverStatus;
    fullName: string | null;
    phoneE164: string | null;
    email: string | null;
  };
  zoneName: string;
  requiredKycDocs: string[];
  vehicles: Array<{
    id: string;
    make: string;
    model: string;
    year: number;
    color: string;
    plateNumber: string;
    engineCc: number | null;
  }>;
  documents: Array<{
    id: string;
    docType: string;
    docNumber: string | null;
    status: string;
    storageKey: string;
    viewUrl: string;
    provider: "cloudflare-r2" | "local-dev-mock";
    expiresAt: string | null;
    createdAt: string;
  }>;
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T;
  if (!res.ok) {
    throw new Error(data.error?.message ?? `Request failed (${res.status})`);
  }
  return data;
}

export async function requestOtp(channel: OtpChannel, target: string) {
  const payload =
    channel === "EMAIL" ? { channel, email: target } : { channel, phone: target };
  const res = await fetch("/api/v1/auth/otp/request", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  return parseJson<{ sent: boolean; channel: OtpChannel; devOtpCode?: string }>(res);
}

export async function verifyOtp(channel: OtpChannel, target: string, code: string) {
  const payload =
    channel === "EMAIL"
      ? { channel, email: target, code }
      : { channel, phone: target, code };
  const res = await fetch("/api/v1/auth/otp/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  return parseJson<AdminSession>(res);
}

export async function fetchHealth(): Promise<SystemHealth> {
  const res = await fetch("/api/health");
  return parseJson<SystemHealth>(res);
}

export async function fetchFinanceSummary(token: string): Promise<FinanceSummary> {
  const res = await fetch("/api/v1/admin/finance/summary", {
    headers: { Authorization: `Bearer ${token}` }
  });
  return parseJson<FinanceSummary>(res);
}

export async function fetchZones(): Promise<{ zones: AdminZone[] }> {
  const res = await fetch("/api/v1/zones");
  return parseJson<{ zones: AdminZone[] }>(res);
}

export async function toggleZonePricingMode(
  token: string,
  zoneId: string,
  pricingMode: PricingMode,
  reason?: string
) {
  const res = await fetch(`/api/v1/admin/zones/${zoneId}/pricing-mode`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ pricingMode, ...(reason ? { reason } : {}) })
  });
  return parseJson<{ zone: { id: string; pricingMode: PricingMode } }>(res);
}

export async function updateCategoryCommission(
  token: string,
  zoneId: string,
  categoryId: string,
  payload: {
    commissionBps: number;
    promoCommissionBps: number | null;
    promoLabel: string | null;
    promoEndsAtIso: string | null;
    reason?: string;
  }
) {
  const res = await fetch(
    `/api/v1/admin/zones/${zoneId}/categories/${categoryId}/commission`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    }
  );
  return parseJson<{ category: AdminVehicleCategory; note: string }>(res);
}

export async function updateDriverLoyaltyCommission(
  token: string,
  driverId: string,
  payload: {
    loyaltyCommissionBps: number | null;
    loyaltyLabel?: string | null;
    reason?: string;
  }
) {
  const res = await fetch(`/api/v1/admin/drivers/${driverId}/loyalty-commission`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });
  return parseJson<{ driver: { id: string; loyaltyCommissionBps: number | null } }>(res);
}

export async function updateZoneBookingFee(
  token: string,
  zoneId: string,
  digitalBookingFeeKobo: number,
  reason?: string
) {
  const res = await fetch(`/api/v1/admin/zones/${zoneId}/booking-fee`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ digitalBookingFeeKobo, ...(reason ? { reason } : {}) })
  });
  return parseJson<{ zone: { id: string; digitalBookingFeeKobo: number } }>(res);
}

export async function fetchDrivers(
  token: string,
  filters?: { status?: string; zoneId?: string }
): Promise<{ drivers: AdminDriverRow[] }> {
  const params = new URLSearchParams();
  if (filters?.status && filters.status !== "ALL") params.set("status", filters.status);
  if (filters?.zoneId) params.set("zoneId", filters.zoneId);
  const qs = params.toString();
  const res = await fetch(`/api/v1/admin/drivers${qs ? `?${qs}` : ""}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  return parseJson<{ drivers: AdminDriverRow[] }>(res);
}

export async function updateDriverStatus(
  token: string,
  driverId: string,
  status: DriverStatus,
  reason?: string
) {
  const res = await fetch(`/api/v1/admin/drivers/${driverId}/status`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ status, reason })
  });
  return parseJson<{ driver: { id: string; status: DriverStatus } }>(res);
}

export async function runExpiredDocSweep(token: string): Promise<SweepResult> {
  const res = await fetch("/api/v1/admin/drivers/sweep-expired", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` }
  });
  return parseJson<SweepResult>(res);
}

export async function fetchOpsOverview(token: string): Promise<OpsOverviewResponse> {
  const res = await fetch("/api/v1/admin/ops/overview", {
    headers: { Authorization: `Bearer ${token}` }
  });
  return parseJson<OpsOverviewResponse>(res);
}

export async function resolveIncident(
  token: string,
  incidentId: string,
  resolutionNote: string
) {
  const res = await fetch(`/api/v1/admin/incidents/${incidentId}/resolve`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ resolutionNote })
  });
  return parseJson<{ incident: { id: string; status: string } }>(res);
}

export async function forceCancelTrip(token: string, tripId: string, reason: string) {
  const res = await fetch(`/api/v1/admin/trips/${tripId}/force-cancel`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ reason })
  });
  return parseJson<{ trip: { id: string; status: string } }>(res);
}

export async function fetchDriverDocuments(
  token: string,
  driverId: string
): Promise<AdminDriverDocumentsResponse> {
  const res = await fetch(`/api/v1/admin/drivers/${driverId}/documents`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  return parseJson<AdminDriverDocumentsResponse>(res);
}

export async function reviewDriverDocument(
  token: string,
  driverId: string,
  docId: string,
  decision: "APPROVED" | "REJECTED",
  rejectionReason?: string
): Promise<{ document: { id: string; status: string } }> {
  const res = await fetch(`/api/v1/admin/drivers/${driverId}/documents/${docId}/review`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      decision,
      ...(rejectionReason ? { rejectionReason } : {})
    })
  });
  return parseJson<{ document: { id: string; status: string } }>(res);
}

export async function downloadDriverRegistryCsv(token: string, zoneId?: string): Promise<void> {
  const params = new URLSearchParams({ format: "csv" });
  if (zoneId) params.set("zoneId", zoneId);
  const res = await fetch(`/api/v1/admin/drivers/export?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) throw new Error(`Export failed (${res.status})`);
  const csvText = await res.text();
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ryvv-driver-registry-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

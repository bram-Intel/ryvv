import { Platform } from "react-native";
import Constants from "expo-constants";
import type {
  CreateTripRequestInput,
  DriverLocationPing,
  DriverStatus,
  GeoPoint,
  OtpChannel,
  PricingMode,
  ResolvedTripPricingMode,
  TripChatMessagePayload,
  TripStatus,
  UserRole
} from "@ryvv/shared";
import { createIdempotencyKey } from "../geo/landmarks";

export interface AuthUser {
  id: string;
  role: UserRole;
  phoneE164: string | null;
  email: string | null;
  fullName: string | null;
  avatarUrl?: string | null;
  phoneVerified: boolean;
  emailVerified: boolean;
}

export interface MobileSession {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  user: AuthUser;
}

export interface ZoneCategory {
  id: string;
  code: string;
  name: string;
  seatCapacity: number;
  baseFareKobo: number;
  perKmKobo: number;
  perMinuteKobo: number;
  minFareKobo: number;
  commissionBps: number;
  minBidRatioBps: number;
}

export interface ServiceZoneSummary {
  id: string;
  slug: string;
  name: string;
  stateCode: string;
  currency: string;
  pricingMode: PricingMode;
  stateLevyKobo: number;
  digitalBookingFeeKobo?: number;
  requiredKycDocs: string[];
  categories: ZoneCategory[];
}

export interface CachedPlaceResult {
  id: string;
  zoneId: string;
  name: string;
  address: string;
  placeId: string | null;
  lat: number;
  lng: number;
}

export interface CategoryFareEstimate {
  categoryId: string;
  code: string;
  name: string;
  seatCapacity: number;
  pricingMode: ResolvedTripPricingMode;
  recommendedFareKobo: number;
  minBidFareKobo: number;
  maxBidFareKobo?: number;
}

export interface TripEstimateResponse {
  zone: {
    id: string;
    slug: string;
    name: string;
    pricingMode: PricingMode;
    stateLevyKobo: number;
    digitalBookingFeeKobo?: number;
  };
  route: {
    distanceMeters: number;
    durationSeconds: number;
    polyline?: string | null;
    points?: GeoPoint[];
    source?: "osrm" | "cache" | "fallback";
  };
  estimates: CategoryFareEstimate[];
}

export interface TripHistoryDriverSummary {
  driverId: string;
  fullName: string;
  avatarUrl?: string | null;
  phoneE164?: string | null;
  ratingAvg: number;
  completedTripsCount: number;
  vehicleSummary: string;
  plateNumber: string | null;
}

export interface TripRecord {
  id: string;
  riderId: string;
  driverId: string | null;
  zoneId: string;
  categoryId: string;
  categoryCode?: string;
  categoryName?: string;
  status: TripStatus;
  pricingMode: ResolvedTripPricingMode;
  paymentMethod: "CASH" | "WALLET" | "CARD";
  pickupLat: number;
  pickupLng: number;
  pickupAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  dropoffAddress: string;
  estimatedDistanceM: number;
  estimatedDurationS: number;
  actualDurationS?: number;
  recommendedFareKobo: number;
  proposedFareKobo: number;
  agreedFareKobo: number | null;
  appliedCommissionBps?: number | null;
  appliedCommissionSource?: string | null;
  platformCommissionKobo?: number | null;
  stateLevyKobo?: number | null;
  riderBookingFeeKobo?: number;
  driverNetKobo?: number | null;
  pickupPin: string | null;
  version: number;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  driverSummary?: TripHistoryDriverSummary | null;
  myRating?: {
    stars: number;
    tags: string[];
    comment: string | null;
  } | null;
}

export interface DriverTrustProfile {
  driverId: string;
  fullName: string;
  avatarUrl: string | null;
  completedTripsCount: number;
  ratingAvg: number;
  ratingCount: number;
  memberSinceIso: string;
  vehicleSummary: string;
  plateNumber: string | null;
  verifications: Array<{
    code: string;
    title: string;
    description: string;
    verified: boolean;
  }>;
  compliments: Array<{ tag: string; count: number }>;
  recentReviews: Array<{
    id: string;
    stars: number;
    comment: string;
    createdAtIso: string;
  }>;
}

export interface TripOfferRecord {
  id: string;
  tripId: string;
  driverId: string;
  offeredFareKobo: number;
  etaSeconds: number;
  status: string;
  expiresAt: string;
  driverName?: string;
  driverRating?: number;
  driverCompletedTripsCount?: number;
  driverAvatarUrl?: string | null;
  vehicleSummary?: string;
}

export interface AssignedDriverSummary {
  driverId: string;
  fullName: string;
  phoneE164: string | null;
  avatarUrl?: string | null;
  ratingAvg: number;
  completedTripsCount: number;
  vehicle: {
    make: string;
    model: string;
    year: number;
    color: string;
    plateNumber: string;
  } | null;
}

export interface OpenTripRequestSummary {
  tripId: string;
  pricingMode: ResolvedTripPricingMode;
  pickupAddress: string;
  dropoffAddress: string;
  pickup: GeoPoint;
  dropoff: GeoPoint;
  proposedFareKobo: number;
  distanceMeters: number;
  expiresAtIso: string;
  earningsBreakdown?: {
    grossFareKobo: number;
    commissionBps: number;
    commissionSource: string;
    commissionLabel: string;
    platformCommissionKobo: number;
    stateLevyKobo: number;
    driverNetKobo: number;
  };
}

export interface ActiveTripResponse {
  activeTrip: TripRecord | null;
  offers: TripOfferRecord[];
  openRequests?: OpenTripRequestSummary[];
  driverLocation: { lat: number; lng: number; heading?: number } | null;
  assignedDriver?: AssignedDriverSummary | null;
  riderSummary?: { fullName: string; avatarUrl: string | null } | null;
  routePoints?: GeoPoint[];
}

export interface DriverKycChecklistItem {
  docType: string;
  status: string;
  expiresAt: string | null;
}

export interface DriverMeResponse {
  driver: {
    id: string;
    userId: string;
    zoneId: string;
    status: DriverStatus;
    isOnline: boolean;
    ratingAvg: string;
    completedTripsCount: number;
    suspensionReason: string | null;
  };
  zone: {
    id: string;
    slug: string;
    name: string;
    requiredKycDocs: string[];
    driverDebtCeilingKobo: number;
  } | null;
  vehicles: Array<{
    id: string;
    make: string;
    model: string;
    year: number;
    color: string;
    plateNumber: string;
    engineCc: number | null;
    isPrimary: boolean;
  }>;
  kycChecklist: DriverKycChecklistItem[];
}

export interface FinanceMeResponse {
  walletBalanceKobo: number;
  driver?: {
    earningsBalanceKobo: number;
    commissionOwedKobo: number;
    debtCeilingKobo: number;
    dispatchBlockedByDebt: boolean;
  };
  recentEntries: Array<{
    id: string;
    amountKobo: number;
    entryType: string;
    description: string | null;
    createdAt: string;
  }>;
}

export interface PaymentTxResponse {
  transaction: {
    id: string;
    reference: string;
    amountKobo: number;
    status: string;
    authorizationUrl: string | null;
  };
  idempotentReplay: boolean;
}

export class RyvvApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "RyvvApiError";
  }
}

export function resolveDefaultApiUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.replace(/\/+$/, "");
  }

  // On physical iOS/Android devices running via Expo Go / Dev Client over LAN,
  // derive the dev PC's LAN IP directly from Metro's hostUri (e.g. "10.173.28.82:8081").
  if (Platform.OS !== "web") {
    const hostUri =
      Constants.expoConfig?.hostUri ??
      (Constants as unknown as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } })
        .manifest2?.extra?.expoGo?.debuggerHost;
    if (hostUri) {
      const host = hostUri.split(":")[0]?.trim();
      if (host && host !== "localhost" && host !== "127.0.0.1") {
        return `http://${host}:4000`;
      }
    }
  }

  if (Platform.OS === "android") {
    return "http://10.0.2.2:4000";
  }
  return "http://127.0.0.1:4000";
}

export interface RyvvApiClientConfig {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  getSession: () => MobileSession | null;
  onSessionRotated: (next: MobileSession) => Promise<void> | void;
  onSessionRevoked: () => Promise<void> | void;
}

/**
 * Production-grade mobile REST client with single-flight JWT refresh mutex.
 * Prevents concurrent 401 responses from replaying an already-rotated refresh token
 * (which our backend security layer rightfully flags as TOKEN_REUSE_DETECTED).
 */
export class RyvvMobileApiClient {
  public readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private refreshInFlight: Promise<string | null> | null = null;
  /** O(1) Single-Flight GET Coalescer: collapses simultaneous identical GET calls into 1 RTT */
  private readonly inFlightGets = new Map<string, Promise<unknown>>();

  constructor(private readonly config: RyvvApiClientConfig) {
    this.baseUrl = (config.baseUrl ?? resolveDefaultApiUrl()).replace(/\/+$/, "");
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  private isRetryablePath(method: string, path: string): boolean {
    if (method === "GET") return true;
    if (method === "POST") {
      // Safe idempotent trip transitions & idempotency-keyed writes
      return /\/v1\/trips(\/[^/]+\/(arrive|start|complete|accept|decline|cancel|offers|offers\/[^/]+\/(accept|reject)))?$/.test(
        path
      );
    }
    return false;
  }

  private async refreshAccessTokenSingleFlight(): Promise<string | null> {
    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    this.refreshInFlight = (async () => {
      const current = this.config.getSession();
      if (!current?.refreshToken) return null;

      try {
        const res = await this.fetchImpl(`${this.baseUrl}/v1/auth/token/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: current.refreshToken })
        });
        if (!res.ok) {
          await this.config.onSessionRevoked();
          return null;
        }
        const rotated = (await res.json()) as {
          accessToken: string;
          refreshToken: string;
          expiresInSeconds: number;
        };
        const updated: MobileSession = {
          ...current,
          accessToken: rotated.accessToken,
          refreshToken: rotated.refreshToken,
          expiresInSeconds: rotated.expiresInSeconds
        };
        await this.config.onSessionRotated(updated);
        return updated.accessToken;
      } catch {
        return null;
      } finally {
        this.refreshInFlight = null;
      }
    })();

    return this.refreshInFlight;
  }

  async request<T>(
    path: string,
    options: {
      method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
      body?: unknown;
      auth?: boolean;
      retryOn401?: boolean;
      signal?: AbortSignal;
      timeoutMs?: number;
      maxRetries?: number;
    } = {}
  ): Promise<T> {
    const method = options.method ?? "GET";
    const coalesceKey =
      method === "GET" && !options.signal ? `${options.auth === false ? "pub" : "auth"}:${path}` : null;

    if (coalesceKey) {
      const existing = this.inFlightGets.get(coalesceKey);
      if (existing) {
        return existing as Promise<T>;
      }
    }

    const promise = this.executeRequestWithRetry<T>(path, options);
    if (coalesceKey) {
      this.inFlightGets.set(coalesceKey, promise);
      const cleanup = () => {
        if (this.inFlightGets.get(coalesceKey) === promise) {
          this.inFlightGets.delete(coalesceKey);
        }
      };
      // Attach BOTH fulfillment and rejection handlers so cleanup never spawns an unhandledrejection
      promise.then(cleanup, cleanup);
    }
    return promise;
  }

  private async executeRequestWithRetry<T>(
    path: string,
    options: {
      method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
      body?: unknown;
      auth?: boolean;
      retryOn401?: boolean;
      signal?: AbortSignal;
      timeoutMs?: number;
      maxRetries?: number;
    }
  ): Promise<T> {
    const {
      method = "GET",
      body,
      auth = true,
      retryOn401 = true,
      signal,
      timeoutMs = 15_000,
      maxRetries = this.isRetryablePath(method, path) ? 2 : 0
    } = options;

    let attempt = 0;
    while (true) {
      try {
        return await this.executeSingleRequest<T>(path, {
          method,
          body,
          auth,
          retryOn401,
          signal,
          timeoutMs
        });
      } catch (err) {
        const isTransient =
          err instanceof RyvvApiError &&
          (err.code === "NETWORK_ERROR" ||
            err.status === 502 ||
            err.status === 503 ||
            err.status === 504);

        if (!isTransient || attempt >= maxRetries || signal?.aborted) {
          throw err;
        }
        attempt += 1;
        const backoffMs = attempt === 1 ? 350 : 900;
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }
  }

  private async executeSingleRequest<T>(
    path: string,
    options: {
      method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
      body?: unknown;
      auth: boolean;
      retryOn401: boolean;
      signal?: AbortSignal;
      timeoutMs: number;
    }
  ): Promise<T> {
    const { method, body, auth, retryOn401, signal, timeoutMs } = options;
    const headers: Record<string, string> = {};
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const session = this.config.getSession();
    if (auth && session?.accessToken) {
      headers.Authorization = `Bearer ${session.accessToken}`;
    }

    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(), timeoutMs);
    const onExternalAbort = () => timeoutController.abort();
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timer);
        timeoutController.abort();
      } else {
        signal.addEventListener("abort", onExternalAbort, { once: true });
      }
    }

    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: timeoutController.signal
      });
    } catch (err) {
      if (signal?.aborted) {
        throw new RyvvApiError(0, "ABORTED", "Request cancelled.");
      }
      throw new RyvvApiError(
        0,
        "NETWORK_ERROR",
        err instanceof Error && err.name === "AbortError"
          ? "Connection timed out. Please try again."
          : "Network unavailable. Check your connection and try again."
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onExternalAbort);
    }

    if (res.status === 401 && auth && retryOn401 && session?.refreshToken) {
      const freshToken = await this.refreshAccessTokenSingleFlight();
      if (freshToken) {
        return this.executeSingleRequest<T>(path, {
          method,
          body,
          auth,
          retryOn401: false,
          signal,
          timeoutMs
        });
      }
    }

    const raw = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errObj = (raw as { error?: { code?: string; message?: string; details?: unknown } })
        .error;
      const fallbackMsg =
        res.status === 502 || res.status === 503 || res.status === 504
          ? "Temporary server connection hiccup. Please try again."
          : `Request failed (${res.status})`;
      throw new RyvvApiError(
        res.status,
        errObj?.code ?? `HTTP_${res.status}`,
        errObj?.message ?? fallbackMsg,
        errObj?.details
      );
    }

    return raw as T;
  }

  // ---- Identity & Multi-Channel OTP ----
  requestOtp(params: { channel: OtpChannel; target: string; purpose?: "LOGIN" | "RECOVERY" }) {
    const payload =
      params.channel === "EMAIL"
        ? { channel: params.channel, email: params.target, purpose: params.purpose ?? "LOGIN" }
        : { channel: params.channel, phone: params.target, purpose: params.purpose ?? "LOGIN" };
    return this.request<{
      sent: boolean;
      channel: OtpChannel;
      provider: string;
      expiresInSeconds: number;
      devOtpCode?: string;
    }>("/v1/auth/otp/request", { method: "POST", body: payload, auth: false });
  }

  verifyOtp(params: {
    channel: OtpChannel;
    target: string;
    code: string;
    intendedRole: "RIDER" | "DRIVER";
    fullName?: string;
    deviceInfo?: string;
  }) {
    const payload = {
      channel: params.channel,
      ...(params.channel === "EMAIL" ? { email: params.target } : { phone: params.target }),
      code: params.code,
      intendedRole: params.intendedRole,
      ...(params.fullName ? { fullName: params.fullName } : {}),
      deviceInfo: params.deviceInfo ?? `${Platform.OS}-ryvv`
    };
    return this.request<MobileSession>("/v1/auth/otp/verify", {
      method: "POST",
      body: payload,
      auth: false
    });
  }

  signInWithGoogle(params: {
    idToken: string;
    intendedRole: "RIDER" | "DRIVER";
    deviceInfo?: string;
  }) {
    return this.request<MobileSession & { isNewUser: boolean }>("/v1/auth/oauth/google", {
      method: "POST",
      body: {
        ...params,
        deviceInfo: params.deviceInfo ?? `${Platform.OS}-ryvv`
      },
      auth: false
    });
  }

  logout(refreshToken: string) {
    return this.request<{ loggedOut: boolean }>("/v1/auth/logout", {
      method: "POST",
      body: { refreshToken },
      auth: false
    });
  }

  getMe() {
    return this.request<AuthUser>("/v1/auth/me");
  }

  updateProfile(input: { fullName?: string; email?: string; avatarStorageKey?: string }) {
    return this.request<AuthUser>("/v1/auth/me", {
      method: "PATCH",
      body: input
    });
  }

  presignAvatarUpload(contentType = "image/jpeg") {
    return this.request<{ uploadUrl: string; storageKey: string; expiresInSeconds: number }>(
      "/v1/auth/me/avatar/presign",
      {
        method: "POST",
        body: { contentType }
      }
    );
  }

  deleteAccount() {
    return this.request<{ deleted: boolean; deletedAtIso: string }>("/v1/auth/me", {
      method: "DELETE"
    });
  }

  registerPushToken(params: { token: string; platform: "android" | "ios" | "web" }) {
    return this.request<{ registered: boolean; provider: "fcm" | "expo" }>("/v1/auth/push-token", {
      method: "POST",
      body: params
    });
  }

  unregisterPushToken(token: string) {
    return this.request<{ removed: boolean }>("/v1/auth/push-token", {
      method: "DELETE",
      body: { token }
    });
  }

  // ---- Zones & Landmarks (PostGIS + pg_trgm Cache) ----
  listZones() {
    return this.request<{ zones: ServiceZoneSummary[] }>("/v1/zones", { auth: false });
  }

  resolveZone(lat: number, lng: number) {
    return this.request<{ supported: boolean; zone: ServiceZoneSummary }>(
      `/v1/zones/resolve?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
      { auth: false }
    );
  }

  searchPlaces(q: string, zoneId?: string) {
    const params = new URLSearchParams({ q });
    if (zoneId) params.set("zoneId", zoneId);
    return this.request<{ source: string; places: CachedPlaceResult[] }>(
      `/v1/zones/places/search?${params.toString()}`,
      { auth: false }
    );
  }

  // ---- Trips (Dual Pricing: inDrive BIDDING & Fixed) ----
  estimateFares(pickup: GeoPoint, dropoff: GeoPoint, signal?: AbortSignal) {
    return this.request<TripEstimateResponse>("/v1/trips/estimate", {
      method: "POST",
      body: { pickup, dropoff },
      auth: false,
      signal
    });
  }

  getActiveTrip() {
    return this.request<ActiveTripResponse>("/v1/trips/active");
  }

  getTripHistory(limit = 25, perspective?: "RIDER" | "DRIVER") {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (perspective) qs.set("perspective", perspective);
    return this.request<{ trips: TripRecord[] }>(`/v1/trips/history?${qs.toString()}`);
  }

  createTrip(input: Omit<CreateTripRequestInput, "idempotencyKey"> & { idempotencyKey?: string }) {
    return this.request<{ trip: TripRecord; idempotentReplay: boolean; dispatchedDriverIds: string[] }>(
      "/v1/trips",
      {
        method: "POST",
        body: {
          ...input,
          idempotencyKey: input.idempotencyKey ?? createIdempotencyKey()
        }
      }
    );
  }

  submitDriverOffer(tripId: string, params: { offeredFareKobo: number; etaSeconds: number }) {
    return this.request<{ offer: TripOfferRecord; idempotentReplay: boolean }>(
      `/v1/trips/${tripId}/offers`,
      {
        method: "POST",
        body: {
          idempotencyKey: createIdempotencyKey(),
          offeredFareKobo: params.offeredFareKobo,
          etaSeconds: params.etaSeconds
        }
      }
    );
  }

  acceptTripOffer(tripId: string, offerId: string) {
    return this.request<{ trip: TripRecord }>(`/v1/trips/${tripId}/offers/${offerId}/accept`, {
      method: "POST",
      body: { idempotencyKey: createIdempotencyKey() }
    });
  }

  rejectTripOffer(tripId: string, offerId: string) {
    return this.request<{ offer: TripOfferRecord }>(`/v1/trips/${tripId}/offers/${offerId}/reject`, {
      method: "POST"
    });
  }

  declineTripRequest(tripId: string) {
    return this.request<{ declined: boolean; tripId: string; redispatchedDriverIds: string[] }>(
      `/v1/trips/${tripId}/decline`,
      { method: "POST" }
    );
  }

  acceptFixedTrip(tripId: string) {
    return this.request<{ trip: TripRecord }>(`/v1/trips/${tripId}/accept`, { method: "POST" });
  }

  markDriverArrived(tripId: string) {
    return this.request<{ trip: TripRecord }>(`/v1/trips/${tripId}/arrive`, { method: "POST" });
  }

  startTrip(tripId: string, pickupPin?: string) {
    return this.request<{ trip: TripRecord }>(`/v1/trips/${tripId}/start`, {
      method: "POST",
      body: pickupPin ? { pickupPin } : {}
    });
  }

  completeTrip(tripId: string) {
    return this.request<{ trip: TripRecord }>(`/v1/trips/${tripId}/complete`, { method: "POST" });
  }

  cancelTrip(tripId: string, reason?: string) {
    return this.request<{ trip: TripRecord; redispatched?: boolean }>(`/v1/trips/${tripId}/cancel`, {
      method: "POST",
      body: reason ? { reason } : {}
    });
  }

  triggerSos(tripId: string, payload: { description?: string; lat?: number; lng?: number }) {
    return this.request<{ incident: { id: string; severity: string } }>(`/v1/trips/${tripId}/sos`, {
      method: "POST",
      body: payload
    });
  }

  getTripMessages(tripId: string) {
    return this.request<{ messages: TripChatMessagePayload[] }>(`/v1/trips/${tripId}/messages`);
  }

  sendTripMessage(tripId: string, body: string) {
    return this.request<{ message: TripChatMessagePayload }>(`/v1/trips/${tripId}/messages`, {
      method: "POST",
      body: { body }
    });
  }

  logTripCall(
    tripId: string,
    kind: "CALL_OUTGOING" | "CALL_INCOMING" | "CALL_MISSED",
    label?: string
  ) {
    return this.request<{ message: TripChatMessagePayload }>(`/v1/trips/${tripId}/call-log`, {
      method: "POST",
      body: label ? { kind, label } : { kind }
    });
  }

  getTripCallToken(tripId: string) {
    return this.request<{
      provider: "agora" | "webrtc";
      channelName: string;
      expiresInSeconds: number;
      agora?: { appId: string; token: string; uid: number };
      webrtc?: { iceServers: Array<{ urls: string[] }> };
    }>(`/v1/trips/${tripId}/call-token`, { method: "POST" });
  }

  hideTripFromHistory(tripId: string) {
    return this.request<{ hidden: boolean; tripId: string }>(`/v1/trips/${tripId}/history`, {
      method: "DELETE"
    });
  }

  getDriverTrustProfile(driverId: string) {
    return this.request<DriverTrustProfile>(`/v1/drivers/${driverId}/trust-profile`);
  }

  rateTrip(tripId: string, payload: { stars: number; tags?: string[]; comment?: string }) {
    return this.request<{ rating: { id: string; stars: number }; updatedDriverRatingAvg: number | null }>(
      `/v1/trips/${tripId}/rate`,
      {
        method: "POST",
        body: payload
      }
    );
  }

  // ---- Driver Onboarding, KYC & GPS ----
  onboardDriver(input: {
    zoneSlug: string;
    vehicleCategoryCode: string;
    vehicle: {
      make: string;
      model: string;
      year: number;
      color: string;
      plateNumber: string;
      engineCc?: number;
    };
  }) {
    return this.request<{ driver: DriverMeResponse["driver"]; requiredKycDocs: string[] }>(
      "/v1/drivers/onboarding",
      { method: "POST", body: input }
    );
  }

  getDriverProfile() {
    return this.request<DriverMeResponse>("/v1/drivers/me");
  }

  presignDocumentUpload(
    docType: string,
    contentType = "image/jpeg",
    fileSizeBytes = 256_000
  ) {
    return this.request<{ uploadUrl: string; storageKey: string; expiresInSeconds: number }>(
      "/v1/drivers/documents/presign",
      { method: "POST", body: { docType, contentType, fileSizeBytes } }
    );
  }

  submitDriverDocument(input: {
    docType: string;
    storageKey: string;
    docNumber?: string;
    expiresAtIso?: string;
  }) {
    return this.request<{ document: { id: string; status: string }; driverStatus: DriverStatus }>(
      "/v1/drivers/documents",
      { method: "POST", body: input }
    );
  }

  setDriverAvailability(online: boolean, coords?: GeoPoint) {
    return this.request<{ online: boolean }>("/v1/drivers/availability", {
      method: "PATCH",
      body: coords ? { online, lat: coords.lat, lng: coords.lng } : { online }
    });
  }

  sendLocationPing(ping: DriverLocationPing) {
    return this.request<{ accepted: boolean }>("/v1/drivers/location", {
      method: "POST",
      body: ping
    });
  }

  // ---- Finance (Wallet Escrow & Paystack Commission Settlement) ----
  getFinanceSummary() {
    return this.request<FinanceMeResponse>("/v1/finance/me");
  }

  initializeWalletTopup(amountKobo: number) {
    return this.request<PaymentTxResponse>("/v1/finance/wallet/topup", {
      method: "POST",
      body: { idempotencyKey: createIdempotencyKey(), amountKobo }
    });
  }

  initializeCommissionSettlement(amountKobo?: number) {
    return this.request<PaymentTxResponse>("/v1/finance/driver/commission/settle", {
      method: "POST",
      body: {
        idempotencyKey: createIdempotencyKey(),
        ...(amountKobo ? { amountKobo } : {})
      }
    });
  }

  initializeDirectTripPaystack(tripId: string) {
    return this.request<
      PaymentTxResponse & {
        breakdown: {
          agreedFareKobo: number;
          riderBookingFeeKobo: number;
          totalPayableKobo: number;
        };
      }
    >(`/v1/finance/trips/${tripId}/paystack/initialize`, {
      method: "POST",
      body: { idempotencyKey: createIdempotencyKey() }
    });
  }
}

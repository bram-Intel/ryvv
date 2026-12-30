import type { OfferStatus, ResolvedTripPricingMode } from "../constants/enums.js";
import type { TripStatus } from "../fsm/trip-fsm.js";
import type { GeoPoint } from "../geo/geo-utils.js";
import type { CommissionRateSource } from "../pricing/fare-calculator.js";
import type { DriverLocationPing } from "./trip-schemas.js";

export interface DriverEarningsBreakdown {
  grossFareKobo: number;
  commissionBps: number;
  commissionSource: CommissionRateSource;
  commissionLabel: string;
  platformCommissionKobo: number;
  stateLevyKobo: number;
  driverNetKobo: number;
}

export interface TripOfferPayload {
  offerId: string;
  tripId: string;
  driverId: string;
  driverName: string;
  driverRating: number;
  driverCompletedTripsCount?: number;
  driverAvatarUrl?: string | null;
  vehicleSummary: string;
  offeredFareKobo: number;
  etaSeconds: number;
  status: OfferStatus;
  expiresAtIso: string;
}

export interface TripStateUpdatePayload {
  tripId: string;
  status: TripStatus;
  version: number;
  pricingMode: ResolvedTripPricingMode;
  agreedFareKobo: number | null;
  driverId: string | null;
  driverName?: string;
  pickupPin?: string;
  updatedAtIso: string;
}

export interface DriverLocationBroadcastPayload {
  tripId: string;
  driverId: string;
  location: GeoPoint;
  heading?: number;
  etaSeconds?: number;
  timestampMs: number;
}

export type TripMessageType =
  | "TEXT"
  | "AUTO"
  | "CALL_OUTGOING"
  | "CALL_INCOMING"
  | "CALL_MISSED";

export interface TripChatMessagePayload {
  id: string;
  tripId: string;
  senderUserId: string;
  senderRole: "RIDER" | "DRIVER" | "ADMIN" | "OPS";
  senderName: string;
  messageType?: TripMessageType;
  body: string;
  createdAtIso: string;
}

export interface RiderLocationSharePayload {
  tripId: string;
  sharing: boolean;
  location?: GeoPoint;
  timestampMs: number;
}

export type TripCallSignalKind =
  | "RINGING"
  | "ACCEPTED"
  | "DECLINED"
  | "ENDED"
  | "SDP_OFFER"
  | "SDP_ANSWER"
  | "ICE_CANDIDATE";

export interface TripCallSignalPayload {
  tripId: string;
  callId: string;
  signal: TripCallSignalKind;
  fromUserId?: string;
  fromRole?: "RIDER" | "DRIVER";
  fromName?: string;
  fromAvatarUrl?: string | null;
  sdp?: string;
  candidate?: {
    candidate: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
  };
  timestampMs: number;
}

/** Strictly typed Socket.IO events emitted by Mobile/Admin clients to API */
export interface ClientToServerEvents {
  "driver:location:ping": (payload: DriverLocationPing) => void;
  "driver:availability:set": (payload: { online: boolean }) => void;
  "trip:room:join": (payload: { tripId: string }) => void;
  "trip:room:leave": (payload: { tripId: string }) => void;
  "trip:chat:send": (payload: { tripId: string; body: string }) => void;
  "trip:rider:location": (payload: RiderLocationSharePayload) => void;
  "trip:call:signal": (payload: TripCallSignalPayload) => void;
}

/** Strictly typed Socket.IO events pushed by API to Mobile/Admin clients */
export interface ServerToClientEvents {
  "trip:state:updated": (payload: TripStateUpdatePayload) => void;
  "trip:offer:received": (payload: TripOfferPayload) => void;
  "trip:offer:expired": (payload: { tripId: string; offerId: string }) => void;
  "trip:offer:rejected": (payload: {
    tripId: string;
    offerId: string;
    offeredFareKobo: number;
    reason?: string;
  }) => void;
  "trip:driver:location": (payload: DriverLocationBroadcastPayload) => void;
  "trip:rider:location": (payload: RiderLocationSharePayload) => void;
  "trip:call:signal": (payload: TripCallSignalPayload) => void;
  "trip:chat:message": (payload: TripChatMessagePayload) => void;
  "driver:trip:request": (payload: {
    tripId: string;
    pricingMode: ResolvedTripPricingMode;
    pickupAddress: string;
    dropoffAddress: string;
    pickup: GeoPoint;
    dropoff: GeoPoint;
    proposedFareKobo: number;
    distanceMeters: number;
    expiresAtIso: string;
    earningsBreakdown?: DriverEarningsBreakdown;
  }) => void;
  "system:error": (payload: { code: string; message: string }) => void;
}

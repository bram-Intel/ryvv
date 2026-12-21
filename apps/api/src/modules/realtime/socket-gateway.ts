import type { Server as HttpServer } from "node:http";
import { createAdapter } from "@socket.io/redis-adapter";
import { and, driverProfiles, eq, trips, vehicles, type RyvvDatabase } from "@ryvv/db";
import {
  driverLocationPingSchema,
  type ClientToServerEvents,
  type DriverLocationBroadcastPayload,
  type ResolvedTripPricingMode,
  type ServerToClientEvents,
  type TripOfferPayload,
  type TripStateUpdatePayload
} from "@ryvv/shared";
import type { Redis } from "ioredis";
import { Server as SocketIOServer } from "socket.io";
import type { GeoMatchingService } from "../geo/geo-service.js";
import type { AccessTokenClaims, JwtService } from "../identity/jwt.js";

interface SocketData {
  authUser: AccessTokenClaims;
  driverId?: string;
}

export interface RealtimeGateway {
  io: SocketIOServer<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
  emitTripStateUpdate: (
    tripId: string,
    riderId: string,
    driverUserId: string | null,
    payload: TripStateUpdatePayload
  ) => void;
  emitDriverTripRequest: (
    driverId: string,
    payload: {
      tripId: string;
      pricingMode: ResolvedTripPricingMode;
      pickupAddress: string;
      dropoffAddress: string;
      pickup: { lat: number; lng: number };
      dropoff: { lat: number; lng: number };
      proposedFareKobo: number;
      distanceMeters: number;
      expiresAtIso: string;
    }
  ) => void;
  emitTripOfferReceived: (riderId: string, payload: TripOfferPayload) => void;
  emitTripOfferExpired: (riderId: string, tripId: string, offerId: string) => void;
  emitDriverLocation: (payload: DriverLocationBroadcastPayload) => void;
  close: () => Promise<void>;
}

export function createRealtimeGateway(params: {
  httpServer: HttpServer;
  redis: Redis;
  db: RyvvDatabase;
  jwtService: JwtService;
  geoService: GeoMatchingService;
  corsOrigin: string;
}): RealtimeGateway {
  const pubClient = params.redis.duplicate();
  const subClient = params.redis.duplicate();

  const io = new SocketIOServer<
    ClientToServerEvents,
    ServerToClientEvents,
    Record<string, never>,
    SocketData
  >(params.httpServer, {
    cors: {
      origin:
        params.corsOrigin === "*" ? true : params.corsOrigin.split(",").map((o) => o.trim()),
      credentials: true
    },
    transports: ["websocket", "polling"],
    pingInterval: 20_000,
    pingTimeout: 20_000
  });

  io.adapter(createAdapter(pubClient, subClient));

  // Authenticate every WebSocket handshake with our HS256 JWT
  io.use(async (socket, next) => {
    const rawToken =
      (typeof socket.handshake.auth?.token === "string" ? socket.handshake.auth.token : null) ??
      (typeof socket.handshake.headers.authorization === "string"
        ? socket.handshake.headers.authorization.replace(/^Bearer\s+/i, "")
        : null);

    if (!rawToken) {
      return next(new Error("UNAUTHORIZED"));
    }

    try {
      const claims = await params.jwtService.verifyAccessToken(rawToken);
      socket.data.authUser = claims;

      if (claims.role === "DRIVER") {
        const [profile] = await params.db
          .select({ id: driverProfiles.id })
          .from(driverProfiles)
          .where(eq(driverProfiles.userId, claims.sub))
          .limit(1);
        if (profile) {
          socket.data.driverId = profile.id;
        }
      }
      next();
    } catch {
      next(new Error("INVALID_TOKEN"));
    }
  });

  io.on("connection", (socket) => {
    const { authUser, driverId } = socket.data;
    void socket.join(`user:${authUser.sub}`);
    if (driverId) {
      void socket.join(`driver:${driverId}`);
    }
    if (authUser.role === "ADMIN" || authUser.role === "OPS") {
      void socket.join("ops:all");
    }

    socket.on("trip:room:join", ({ tripId }) => {
      if (tripId) {
        void socket.join(`trip:${tripId}`);
      }
    });

    socket.on("trip:room:leave", ({ tripId }) => {
      if (tripId) {
        void socket.leave(`trip:${tripId}`);
      }
    });

    socket.on("driver:location:ping", async (rawPayload) => {
      if (!driverId) return;
      const parsed = driverLocationPingSchema.safeParse(rawPayload);
      if (!parsed.success) {
        socket.emit("system:error", {
          code: "INVALID_LOCATION_PING",
          message: "Malformed GPS payload."
        });
        return;
      }

      const [profile] = await params.db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.id, driverId))
        .limit(1);

      if (!profile || !profile.isOnline || profile.status !== "APPROVED") return;

      const [primaryVehicle] = await params.db
        .select({ categoryId: vehicles.categoryId })
        .from(vehicles)
        .where(and(eq(vehicles.driverId, driverId), eq(vehicles.isPrimary, true)))
        .limit(1);

      if (!primaryVehicle) return;

      const ingest = await params.geoService.updateDriverLocation({
        driverId,
        zoneId: profile.zoneId,
        categoryId: primaryVehicle.categoryId,
        lat: parsed.data.lat,
        lng: parsed.data.lng,
        heading: parsed.data.heading,
        timestampMs: parsed.data.timestampMs,
        rating: Number(profile.ratingAvg),
        acceptanceRate: Number(profile.acceptanceRate)
      });

      if (!ingest.accepted) {
        socket.emit("system:error", {
          code: "IMPLAUSIBLE_GPS_MOVEMENT",
          message: "GPS update rejected due to implausible velocity."
        });
        return;
      }

      // If driver has an active trip, forward live location directly to the trip room
      const [activeTrip] = await params.db
        .select({ id: trips.id })
        .from(trips)
        .where(and(eq(trips.driverId, driverId), eq(trips.status, "IN_PROGRESS")))
        .limit(1);

      if (activeTrip) {
        io.to(`trip:${activeTrip.id}`).emit("trip:driver:location", {
          tripId: activeTrip.id,
          driverId,
          location: { lat: parsed.data.lat, lng: parsed.data.lng },
          heading: parsed.data.heading,
          timestampMs: parsed.data.timestampMs
        });
      }
    });
  });

  return {
    io,
    emitTripStateUpdate(tripId, riderId, driverUserId, payload) {
      io.to(`trip:${tripId}`).to(`user:${riderId}`).emit("trip:state:updated", payload);
      if (driverUserId) {
        io.to(`user:${driverUserId}`).emit("trip:state:updated", payload);
      }
    },
    emitDriverTripRequest(driverId, payload) {
      io.to(`driver:${driverId}`).emit("driver:trip:request", payload);
    },
    emitTripOfferReceived(riderId, payload) {
      io.to(`user:${riderId}`).to(`trip:${payload.tripId}`).emit("trip:offer:received", payload);
    },
    emitTripOfferExpired(riderId, tripId, offerId) {
      io.to(`user:${riderId}`).to(`trip:${tripId}`).emit("trip:offer:expired", { tripId, offerId });
    },
    emitDriverLocation(payload) {
      io.to(`trip:${payload.tripId}`).emit("trip:driver:location", payload);
    },
    async close() {
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await Promise.allSettled([pubClient.quit(), subClient.quit()]);
    }
  };
}

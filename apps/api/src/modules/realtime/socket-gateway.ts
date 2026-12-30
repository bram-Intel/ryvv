import type { Server as HttpServer } from "node:http";
import { createAdapter } from "@socket.io/redis-adapter";
import {
  and,
  driverProfiles,
  eq,
  inArray,
  tripMessages,
  trips,
  users,
  vehicles,
  type RyvvDatabase
} from "@ryvv/db";
import {
  driverLocationPingSchema,
  haversineDistanceMeters,
  type ClientToServerEvents,
  type DriverLocationBroadcastPayload,
  type ServerToClientEvents,
  type TripChatMessagePayload,
  type TripOfferPayload,
  type TripStateUpdatePayload
} from "@ryvv/shared";
import type { Redis } from "ioredis";
import { Server as SocketIOServer } from "socket.io";
import type { R2StorageService } from "../drivers/storage-service.js";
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
    payload: Parameters<ServerToClientEvents["driver:trip:request"]>[0]
  ) => void;
  emitTripOfferReceived: (riderId: string, payload: TripOfferPayload) => void;
  emitTripOfferExpired: (riderId: string, tripId: string, offerId: string) => void;
  emitTripOfferRejected: (
    driverUserId: string,
    payload: { tripId: string; offerId: string; offeredFareKobo: number; reason?: string }
  ) => void;
  emitDriverLocation: (payload: DriverLocationBroadcastPayload) => void;
  emitTripChatMessage: (
    tripId: string,
    riderId: string,
    driverUserId: string | null,
    payload: TripChatMessagePayload
  ) => void;
  close: () => Promise<void>;
}

export function createRealtimeGateway(params: {
  httpServer: HttpServer;
  redis: Redis;
  db: RyvvDatabase;
  jwtService: JwtService;
  geoService: GeoMatchingService;
  storageService?: R2StorageService;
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

    // Real-time in-trip masked chat between matched Rider and Driver
    socket.on("trip:chat:send", async ({ tripId, body }) => {
      const cleanBody = typeof body === "string" ? body.trim().slice(0, 500) : "";
      if (!tripId || !cleanBody) return;

      const [trip] = await params.db
        .select({
          id: trips.id,
          riderId: trips.riderId,
          driverId: trips.driverId
        })
        .from(trips)
        .where(eq(trips.id, tripId))
        .limit(1);

      if (!trip) return;

      let driverUserId: string | null = null;
      if (trip.driverId) {
        const [drv] = await params.db
          .select({ userId: driverProfiles.userId })
          .from(driverProfiles)
          .where(eq(driverProfiles.id, trip.driverId))
          .limit(1);
        driverUserId = drv?.userId ?? null;
      }

      const isParticipant =
        authUser.sub === trip.riderId ||
        (driverUserId && authUser.sub === driverUserId) ||
        authUser.role === "ADMIN" ||
        authUser.role === "OPS";

      if (!isParticipant) {
        socket.emit("system:error", {
          code: "FORBIDDEN",
          message: "Not authorized to message in this trip."
        });
        return;
      }

      const [sender] = await params.db
        .select({ fullName: users.fullName })
        .from(users)
        .where(eq(users.id, authUser.sub))
        .limit(1);

      const [saved] = await params.db
        .insert(tripMessages)
        .values({
          tripId: trip.id,
          senderUserId: authUser.sub,
          senderRole: authUser.role,
          body: cleanBody
        })
        .returning();

      const chatPayload: TripChatMessagePayload = {
        id: saved!.id,
        tripId: trip.id,
        senderUserId: authUser.sub,
        senderRole: authUser.role === "FINANCE" ? "ADMIN" : authUser.role,
        senderName:
          sender?.fullName ?? (authUser.role === "DRIVER" ? "RYVV Driver" : "RYVV Rider"),
        body: saved!.body,
        createdAtIso: saved!.createdAt.toISOString()
      };

      io.to(`trip:${trip.id}`).to(`user:${trip.riderId}`).emit("trip:chat:message", chatPayload);
      if (driverUserId) {
        io.to(`user:${driverUserId}`).emit("trip:chat:message", chatPayload);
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

      // Forward live driver GPS + computed ETA during pickup approach AND active trip
      const [activeTrip] = await params.db
        .select({
          id: trips.id,
          status: trips.status,
          pickupLat: trips.pickupLat,
          pickupLng: trips.pickupLng,
          dropoffLat: trips.dropoffLat,
          dropoffLng: trips.dropoffLng
        })
        .from(trips)
        .where(
          and(
            eq(trips.driverId, driverId),
            inArray(trips.status, ["ACCEPTED", "DRIVER_ARRIVED", "IN_PROGRESS"])
          )
        )
        .limit(1);

      if (activeTrip) {
        const target =
          activeTrip.status === "IN_PROGRESS"
            ? { lat: activeTrip.dropoffLat, lng: activeTrip.dropoffLng }
            : { lat: activeTrip.pickupLat, lng: activeTrip.pickupLng };
        const distM = haversineDistanceMeters(
          { lat: parsed.data.lat, lng: parsed.data.lng },
          target
        );
        const etaSeconds = Math.max(60, Math.round((distM * 1.25) / 6.67));

        io.to(`trip:${activeTrip.id}`).emit("trip:driver:location", {
          tripId: activeTrip.id,
          driverId,
          location: { lat: parsed.data.lat, lng: parsed.data.lng },
          heading: parsed.data.heading,
          etaSeconds,
          timestampMs: parsed.data.timestampMs
        });
      }
    });

    // Live pickup location sharing from Rider -> assigned Driver (toggleable by rider anytime)
    socket.on("trip:rider:location", async (payload) => {
      if (!payload?.tripId) return;
      const [trip] = await params.db
        .select({
          id: trips.id,
          riderId: trips.riderId,
          driverId: trips.driverId,
          status: trips.status
        })
        .from(trips)
        .where(eq(trips.id, payload.tripId))
        .limit(1);

      if (!trip || trip.riderId !== authUser.sub || !trip.driverId) return;
      if (!["ACCEPTED", "DRIVER_ARRIVED", "IN_PROGRESS"].includes(trip.status)) return;

      const [drv] = await params.db
        .select({ userId: driverProfiles.userId })
        .from(driverProfiles)
        .where(eq(driverProfiles.id, trip.driverId))
        .limit(1);

      if (drv?.userId) {
        io.to(`user:${drv.userId}`).to(`trip:${trip.id}`).emit("trip:rider:location", {
          tripId: trip.id,
          sharing: Boolean(payload.sharing),
          location: payload.sharing ? payload.location : undefined,
          timestampMs: payload.timestampMs ?? Date.now()
        });
      }
    });

    // Private in-trip voice call signaling (RINGING / ACCEPTED / DECLINED / ENDED)
    socket.on("trip:call:signal", async (payload) => {
      if (!payload?.tripId || !payload?.callId || !payload?.signal) return;
      const [trip] = await params.db
        .select({
          id: trips.id,
          riderId: trips.riderId,
          driverId: trips.driverId
        })
        .from(trips)
        .where(eq(trips.id, payload.tripId))
        .limit(1);

      if (!trip || !trip.driverId) return;

      const [drv] = await params.db
        .select({ userId: driverProfiles.userId })
        .from(driverProfiles)
        .where(eq(driverProfiles.id, trip.driverId))
        .limit(1);
      const driverUserId = drv?.userId ?? null;
      if (!driverUserId) return;

      const isRider = authUser.sub === trip.riderId;
      const isDriver = authUser.sub === driverUserId;
      if (!isRider && !isDriver) return;

      const [sender] = await params.db
        .select({ fullName: users.fullName, avatarUrl: users.avatarUrl })
        .from(users)
        .where(eq(users.id, authUser.sub))
        .limit(1);

      const resolvedAvatarUrl = params.storageService
        ? params.storageService.resolveAvatarUrl(sender?.avatarUrl)
        : sender?.avatarUrl && /^https?:\/\//i.test(sender.avatarUrl)
          ? sender.avatarUrl
          : null;

      const targetUserId = isRider ? driverUserId : trip.riderId;
      io.to(`user:${targetUserId}`).emit("trip:call:signal", {
        tripId: trip.id,
        callId: payload.callId,
        signal: payload.signal,
        fromUserId: authUser.sub,
        fromRole: isRider ? "RIDER" : "DRIVER",
        fromName: sender?.fullName ?? (isRider ? "RYVV Rider" : "RYVV Driver"),
        fromAvatarUrl: resolvedAvatarUrl,
        ...(payload.sdp ? { sdp: payload.sdp } : {}),
        ...(payload.candidate ? { candidate: payload.candidate } : {}),
        timestampMs: Date.now()
      });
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
    emitTripOfferRejected(driverUserId, payload) {
      io.to(`user:${driverUserId}`).emit("trip:offer:rejected", payload);
    },
    emitDriverLocation(payload) {
      io.to(`trip:${payload.tripId}`).emit("trip:driver:location", payload);
    },
    emitTripChatMessage(tripId, riderId, driverUserId, payload) {
      io.to(`trip:${tripId}`).to(`user:${riderId}`).emit("trip:chat:message", payload);
      if (driverUserId) {
        io.to(`user:${driverUserId}`).emit("trip:chat:message", payload);
      }
    },
    async close() {
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await Promise.allSettled([pubClient.quit(), subClient.quit()]);
    }
  };
}

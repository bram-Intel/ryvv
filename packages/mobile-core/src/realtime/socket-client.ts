import { io, type Socket } from "socket.io-client";
import type {
  ClientToServerEvents,
  DriverLocationPing,
  RiderLocationSharePayload,
  ServerToClientEvents,
  TripCallSignalPayload
} from "@ryvv/shared";

export type RyvvSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface RyvvSocketClientOptions {
  baseUrl: string;
  getToken: () => string | null;
  onConnectionChange?: (connected: boolean) => void;
  onReconnected?: () => void;
}

/**
 * Authenticated Socket.IO wrapper with automatic trip-room re-subscription
 * and reconnect state reconciliation trigger (calls GET /v1/trips/active).
 */
export class RyvvSocketClient {
  private socket: RyvvSocket | null = null;
  private activeTripRooms = new Set<string>();
  private hasConnectedOnce = false;

  constructor(private readonly options: RyvvSocketClientOptions) {}

  connect(): RyvvSocket | null {
    const token = this.options.getToken();
    if (!token) return null;

    if (this.socket) {
      this.socket.auth = { token };
      if (!this.socket.connected) {
        this.socket.connect();
      }
      return this.socket;
    }

    const socket: RyvvSocket = io(this.options.baseUrl, {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1_000,
      reconnectionDelayMax: 10_000,
      timeout: 15_000
    });

    socket.on("connect", () => {
      this.options.onConnectionChange?.(true);
      for (const tripId of this.activeTripRooms) {
        socket.emit("trip:room:join", { tripId });
      }
      if (this.hasConnectedOnce) {
        this.options.onReconnected?.();
      }
      this.hasConnectedOnce = true;
    });

    socket.on("disconnect", () => {
      this.options.onConnectionChange?.(false);
    });

    this.socket = socket;
    return socket;
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.activeTripRooms.clear();
    this.hasConnectedOnce = false;
    this.options.onConnectionChange?.(false);
  }

  get raw(): RyvvSocket | null {
    return this.socket;
  }

  joinTripRoom(tripId: string): void {
    this.activeTripRooms.add(tripId);
    if (this.socket?.connected) {
      this.socket.emit("trip:room:join", { tripId });
    }
  }

  leaveTripRoom(tripId: string): void {
    this.activeTripRooms.delete(tripId);
    if (this.socket?.connected) {
      this.socket.emit("trip:room:leave", { tripId });
    }
  }

  emitLocationPing(ping: DriverLocationPing): boolean {
    if (!this.socket?.connected) return false;
    this.socket.emit("driver:location:ping", ping);
    return true;
  }

  emitRiderLocation(payload: RiderLocationSharePayload): boolean {
    if (!this.socket?.connected) return false;
    this.socket.emit("trip:rider:location", payload);
    return true;
  }

  emitCallSignal(payload: TripCallSignalPayload): boolean {
    if (!this.socket?.connected) return false;
    this.socket.emit("trip:call:signal", payload);
    return true;
  }
}

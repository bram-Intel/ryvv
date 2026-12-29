"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Car,
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  PhoneCall,
  Radio,
  RefreshCw,
  ShieldCheck
} from "lucide-react";

interface LatLng {
  lat: number;
  lng: number;
}

interface ActiveTrackPayload {
  tripId: string;
  expired: false;
  status: string;
  pickupAddress: string;
  dropoffAddress: string;
  pickup: LatLng;
  dropoff: LatLng;
  driverLocation: (LatLng & { heading?: number }) | null;
  routePoints: LatLng[];
  estimatedDistanceM: number;
  estimatedDurationS: number;
  driver: {
    firstName: string;
    avatarUrl: string | null;
    completedTripsCount: number;
    ratingAvg: number;
    vehicleSummary: string;
    plateNumber: string | null;
  } | null;
  updatedAtIso: string;
}

interface ExpiredTrackPayload {
  tripId: string;
  expired: true;
  status: string;
  completedAtIso: string;
}

interface UnavailableTrackPayload {
  tripId: string;
  unavailable: true;
  reason: string;
}

type TrackPayload = ActiveTrackPayload | ExpiredTrackPayload | UnavailableTrackPayload;

function formatStatusLabel(status: string): string {
  switch (status) {
    case "ACCEPTED":
      return "Driver en route to pickup";
    case "DRIVER_ARRIVED":
      return "Driver arrived at pickup";
    case "IN_PROGRESS":
      return "Trip in progress";
    case "BIDDING_OPEN":
    case "DISPATCHING":
    case "REQUESTED":
      return "Matching verified driver";
    default:
      return status.replace(/_/g, " ");
  }
}

/**
 * Interactive Web-Mercator SVG Route Map over OpenStreetMap embed backdrop.
 * Zero paid map API keys required — renders crisp pickup pin, destination square,
 * road polyline, and live pulsing driver beacon inside WhatsApp/mobile browsers.
 */
function LiveRouteTrackerMap({ data }: { data: ActiveTrackPayload }) {
  const allPoints = useMemo(() => {
    const pts: LatLng[] = [data.pickup, data.dropoff, ...data.routePoints];
    if (data.driverLocation) pts.push(data.driverLocation);
    return pts;
  }, [data]);

  const bounds = useMemo(() => {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const p of allPoints) {
      minLat = Math.min(minLat, p.lat);
      maxLat = Math.max(maxLat, p.lat);
      minLng = Math.min(minLng, p.lng);
      maxLng = Math.max(maxLng, p.lng);
    }
    const latPad = Math.max(0.008, (maxLat - minLat) * 0.28);
    const lngPad = Math.max(0.008, (maxLng - minLng) * 0.28);
    return {
      minLat: minLat - latPad,
      maxLat: maxLat + latPad,
      minLng: minLng - lngPad,
      maxLng: maxLng + lngPad
    };
  }, [allPoints]);

  const project = (pt: LatLng): { x: number; y: number } => {
    const x = ((pt.lng - bounds.minLng) / Math.max(0.0001, bounds.maxLng - bounds.minLng)) * 600;
    const y = ((bounds.maxLat - pt.lat) / Math.max(0.0001, bounds.maxLat - bounds.minLat)) * 300;
    return { x, y };
  };

  const linePoints = (data.routePoints.length >= 2 ? data.routePoints : [data.pickup, data.dropoff])
    .map((p) => {
      const { x, y } = project(p);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const pickupPt = project(data.pickup);
  const dropoffPt = project(data.dropoff);
  const driverPt = data.driverLocation ? project(data.driverLocation) : null;

  const osmUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${bounds.minLng.toFixed(5)}%2C${bounds.minLat.toFixed(5)}%2C${bounds.maxLng.toFixed(5)}%2C${bounds.maxLat.toFixed(5)}&layer=mapnik`;

  return (
    <div className="relative overflow-hidden rounded-card border border-line-subtle bg-[#0a1326]">
      <div className="relative h-64 w-full sm:h-72">
        <iframe
          title="Live RYVV Trip Map"
          src={osmUrl}
          className="pointer-events-none h-full w-full opacity-55 contrast-110 saturate-75"
          loading="lazy"
        />
        <svg
          viewBox="0 0 600 300"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <defs>
            <linearGradient id="ryvvRouteGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#0B4FD9" />
              <stop offset="100%" stopColor="#18A0FB" />
            </linearGradient>
          </defs>
          {/* Glowing route underlay */}
          <polyline
            points={linePoints}
            fill="none"
            stroke="#18A0FB"
            strokeOpacity="0.32"
            strokeWidth="12"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polyline
            points={linePoints}
            fill="none"
            stroke="url(#ryvvRouteGrad)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Pickup marker */}
          <circle cx={pickupPt.x} cy={pickupPt.y} r="10" fill="#FFFFFF" stroke="#0B4FD9" strokeWidth="4" />

          {/* Destination marker */}
          <rect
            x={dropoffPt.x - 8}
            y={dropoffPt.y - 8}
            width="16"
            height="16"
            rx="4"
            fill="#0A1326"
            stroke="#FFFFFF"
            strokeWidth="3"
          />

          {/* Live pulsing driver position */}
          {driverPt ? (
            <g>
              <circle cx={driverPt.x} cy={driverPt.y} r="18" fill="#18A0FB" fillOpacity="0.28">
                <animate attributeName="r" values="12;24;12" dur="2.1s" repeatCount="indefinite" />
                <animate
                  attributeName="fill-opacity"
                  values="0.45;0.05;0.45"
                  dur="2.1s"
                  repeatCount="indefinite"
                />
              </circle>
              <circle
                cx={driverPt.x}
                cy={driverPt.y}
                r="8"
                fill="#18A0FB"
                stroke="#FFFFFF"
                strokeWidth="3"
              />
            </g>
          ) : null}
        </svg>

        <div className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-slate-950/85 px-3 py-1 text-xs font-semibold text-white backdrop-blur">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          {driverPt ? "Live GPS Connected" : "Live Route Overview"}
        </div>
        <div className="absolute bottom-3 right-3 rounded-full bg-slate-950/85 px-3 py-1 font-mono text-[11px] font-semibold text-slate-200 backdrop-blur">
          {(data.estimatedDistanceM / 1000).toFixed(1)} km · ~
          {Math.max(1, Math.round(data.estimatedDurationS / 60))} min
        </div>
      </div>
    </div>
  );
}

export function LiveTrackClient({ tripId }: { tripId: string }) {
  const [data, setData] = useState<TrackPayload | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const res = await fetch(`/api/track/${encodeURIComponent(tripId)}`, {
          cache: "no-store"
        });
        if (!active) return;
        if (res.status === 404 || res.status === 400) {
          setNotFound(true);
          setData(null);
          return;
        }
        const json = (await res.json()) as TrackPayload;
        setData(json);
        setNotFound(false);
        setLastSyncedAt(
          new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
        );
      } catch {
        // keep last snapshot
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    const timer = setInterval(() => void load(), 8_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [tripId]);

  if (loading) {
    return (
      <div className="mt-4 space-y-4 rounded-container border border-line-subtle bg-elevated p-6 shadow-sm">
        <div className="h-6 w-48 animate-pulse rounded bg-surface" />
        <div className="h-64 w-full animate-pulse rounded-card bg-surface" />
        <div className="h-24 w-full animate-pulse rounded-card bg-surface" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mt-4 rounded-container border border-line-subtle bg-elevated p-6 shadow-sm">
        <p className="font-mono text-xs font-medium text-ink-muted">TRIP #{tripId.slice(0, 8)}</p>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-ink-primary">
          Tracking link unavailable
        </h1>
        <p className="mt-2 text-sm text-ink-secondary">
          This live safety link either does not exist or is no longer active. For rider privacy,
          RYVV live tracking links are only accessible while a trip is active.
        </p>
      </div>
    );
  }

  if (data && "unavailable" in data) {
    return (
      <div className="mt-4 rounded-container border border-line-subtle bg-elevated p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
          <div>
            <p className="font-mono text-xs font-medium text-ink-muted">
              TRIP #{tripId.slice(0, 8).toUpperCase()}
            </p>
            <h1 className="mt-1 font-display text-2xl font-extrabold text-ink-primary">
              Live Trip Safety Share
            </h1>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Status Unavailable
          </span>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-ink-secondary">
          Live trip location is temporarily unavailable or this shared link has already ended. If
          the rider is currently on a trip, tap refresh below or contact them directly.
        </p>

        <div className="mt-4">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-xs font-semibold text-ink-primary transition-colors hover:border-line-brand"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh live status</span>
          </button>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-card border border-red-500/25 bg-red-500/10 p-4">
          <div>
            <p className="text-sm font-bold text-red-700 dark:text-red-300">
              Emergency Assistance
            </p>
            <p className="text-xs text-ink-secondary">
              Contact Nigerian emergency services immediately if you have an urgent safety concern.
            </p>
          </div>
          <a
            href="tel:112"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-red-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-red-700"
          >
            <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Emergency 112</span>
          </a>
        </div>
      </div>
    );
  }

  if (data && data.expired) {
    return (
      <div className="mt-4 rounded-container border border-line-subtle bg-elevated p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <p className="font-mono text-xs font-medium text-ink-muted">
              TRIP #{tripId.slice(0, 8).toUpperCase()}
            </p>
            <h1 className="font-display text-xl font-extrabold text-ink-primary">
              Trip Ended · Safety Link Expired
            </h1>
          </div>
        </div>
        <p className="mt-4 text-sm text-ink-secondary">
          This trip finished with status{" "}
          <span className="font-semibold text-ink-primary">{data.status.replace(/_/g, " ")}</span>{" "}
          on {new Date(data.completedAtIso).toLocaleString("en-GB")}. To protect passenger privacy,
          live location and vehicle details have been cleared.
        </p>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="mt-4 rounded-container border border-line-subtle bg-elevated p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
        <div>
          <p className="font-mono text-xs font-medium text-ink-muted">
            TRIP #{tripId.slice(0, 8).toUpperCase()}
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-ink-primary">
            {formatStatusLabel(data.status)}
          </h1>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          <Radio className="h-3.5 w-3.5" aria-hidden="true" />
          Encrypted Live Link
        </span>
      </div>

      {/* Live Map Tracker */}
      <div className="mt-5">
        <LiveRouteTrackerMap data={data} />
        {lastSyncedAt ? (
          <p className="mt-2 flex items-center justify-end gap-1.5 text-[11px] text-ink-muted">
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Auto-refreshing every 8s · Last updated {lastSyncedAt}
          </p>
        ) : null}
      </div>

      {/* Route Stops */}
      <div className="mt-4 space-y-3 rounded-card border border-line-subtle bg-surface p-4">
        <div className="flex items-start gap-3">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
          <div>
            <p className="text-xs font-medium text-ink-muted">Pickup</p>
            <p className="text-sm font-semibold text-ink-primary">{data.pickupAddress}</p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Navigation className="mt-0.5 h-4 w-4 shrink-0 text-brand-sky" aria-hidden="true" />
          <div>
            <p className="text-xs font-medium text-ink-muted">Destination</p>
            <p className="text-sm font-semibold text-ink-primary">{data.dropoffAddress}</p>
          </div>
        </div>
      </div>

      {/* Verified Driver Card */}
      {data.driver ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-card border border-line-subtle bg-surface p-4">
          <div className="flex items-center gap-3">
            {data.driver.avatarUrl ? (
              <img
                src={data.driver.avatarUrl}
                alt={data.driver.firstName}
                className="h-11 w-11 rounded-full border-2 border-brand-sky object-cover"
              />
            ) : (
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-primary text-sm font-bold text-white">
                {data.driver.firstName.slice(0, 1).toUpperCase()}
              </span>
            )}
            <div>
              <p className="text-sm font-semibold text-ink-primary">
                {data.driver.firstName}{" "}
                <span className="ml-1 text-xs font-semibold text-ink-accent">
                  {data.driver.completedTripsCount > 0
                    ? `★ ${data.driver.ratingAvg.toFixed(1)}`
                    : "· New driver"}
                </span>
              </p>
              <p className="font-mono text-xs text-ink-muted">
                {data.driver.vehicleSummary}
                {data.driver.plateNumber ? ` · ${data.driver.plateNumber}` : ""}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-accent">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Verified
          </span>
        </div>
      ) : (
        <div className="mt-4 flex items-center gap-3 rounded-card border border-line-subtle bg-surface p-4 text-sm text-ink-secondary">
          <Car className="h-5 w-5 text-ink-accent" aria-hidden="true" />
          <span>Waiting for driver assignment — vehicle details will appear automatically.</span>
        </div>
      )}

      {/* Emergency Bar */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-card border border-red-500/25 bg-red-500/10 p-4">
        <div>
          <p className="text-sm font-bold text-red-700 dark:text-red-300">Emergency Assistance</p>
          <p className="text-xs text-ink-secondary">
            Live trip links expire automatically once the ride completes.
          </p>
        </div>
        <a
          href="tel:112"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-red-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-red-700"
        >
          <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Emergency 112</span>
        </a>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Car, Clock, MapPin, Navigation, ShieldCheck } from "lucide-react";
import {
  calculateFareEstimate,
  formatNgnFromKobo,
  haversineDistanceMeters,
  validateBidProposal,
  type ZonePricingRule
} from "@ryvv/shared";

interface PresetLandmark {
  label: string;
  lat: number;
  lng: number;
}

interface CityPreset {
  slug: "lagos" | "abuja";
  name: string;
  levyLabel: string;
  avgSpeedMps: number;
  rule: ZonePricingRule;
  landmarks: PresetLandmark[];
}

const CITY_PRESETS: Record<"lagos" | "abuja", CityPreset> = {
  lagos: {
    slug: "lagos",
    name: "Lagos",
    levyLabel: "Includes ₦20 Lagos Road Levy",
    avgSpeedMps: 6.67,
    rule: {
      baseFareKobo: 100_000,
      perKmKobo: 25_000,
      perMinuteKobo: 5_000,
      minFareKobo: 200_000,
      commissionBps: 1_500,
      stateLevyKobo: 2_000,
      minBidRatioBps: 7_500
    },
    landmarks: [
      { label: "Lekki Phase 1 Gate", lat: 6.4474, lng: 3.4723 },
      { label: "Victoria Island (Adeola Odeku)", lat: 6.4281, lng: 3.4219 },
      { label: "MMIA Airport, Ikeja", lat: 6.5774, lng: 3.3212 },
      { label: "Ikeja City Mall", lat: 6.6143, lng: 3.3581 },
      { label: "Yaba Tech", lat: 6.5173, lng: 3.3746 }
    ]
  },
  abuja: {
    slug: "abuja",
    name: "Abuja",
    levyLabel: "Transparent FCT Pricing",
    avgSpeedMps: 10.55,
    rule: {
      baseFareKobo: 90_000,
      perKmKobo: 22_000,
      perMinuteKobo: 4_000,
      minFareKobo: 180_000,
      commissionBps: 1_500,
      stateLevyKobo: 0,
      minBidRatioBps: 7_500
    },
    landmarks: [
      { label: "Wuse II (Adetokunbo Ademola)", lat: 9.0765, lng: 7.4796 },
      { label: "Jabi Lake Mall", lat: 9.0764, lng: 7.4254 },
      { label: "Nnamdi Azikiwe Airport", lat: 9.0068, lng: 7.2632 },
      { label: "Maitama District", lat: 9.0882, lng: 7.4934 },
      { label: "Garki Area 11", lat: 9.0355, lng: 7.5036 }
    ]
  }
};

interface EstimateItem {
  code: string;
  name: string;
  pricingMode: "FIXED" | "BIDDING";
  recommendedFareKobo: number;
  minBidFareKobo: number;
}

const API_ESTIMATE_PATH = "/api/v1/trips/estimate";

export function FareEstimatorCard() {
  const [city, setCity] = useState<"lagos" | "abuja">("lagos");
  const [pickupIdx, setPickupIdx] = useState(0);
  const [dropoffIdx, setDropoffIdx] = useState(1);
  const [selectedCode, setSelectedCode] = useState("ECONOMY");
  const [liveEstimates, setLiveEstimates] = useState<EstimateItem[] | null>(null);
  const [liveRoute, setLiveRoute] = useState<{ distanceMeters: number; durationSeconds: number } | null>(
    null
  );
  const [connectedLive, setConnectedLive] = useState(false);

  const preset = CITY_PRESETS[city];
  const pickup = preset.landmarks[pickupIdx] ?? preset.landmarks[0]!;
  const dropoff = preset.landmarks[dropoffIdx] ?? preset.landmarks[1]!;

  // Deterministic local fallback using exact @ryvv/shared integer-kobo math
  const fallback = useMemo(() => {
    const straight = haversineDistanceMeters(pickup, dropoff);
    const distanceMeters = Math.max(500, Math.round(straight * 1.28));
    const durationSeconds = Math.max(180, Math.round(distanceMeters / preset.avgSpeedMps));
    const tiers = [
      { code: "ECONOMY", name: "RYVV Go", mult: 1 },
      { code: "COMFORT", name: "RYVV Comfort", mult: 1.4 },
      { code: "EXECUTIVE", name: "RYVV Executive", mult: 2.1 }
    ];

    const items: EstimateItem[] = tiers.map((t) => {
      const rule: ZonePricingRule = {
        ...preset.rule,
        baseFareKobo: Math.round(preset.rule.baseFareKobo * t.mult),
        perKmKobo: Math.round(preset.rule.perKmKobo * t.mult),
        perMinuteKobo: Math.round(preset.rule.perMinuteKobo * t.mult),
        minFareKobo: Math.round(preset.rule.minFareKobo * t.mult)
      };
      const est = calculateFareEstimate({ distanceMeters, durationSeconds, rule });
      const bid = validateBidProposal(est.totalFareKobo, est.totalFareKobo, rule);
      return {
        code: t.code,
        name: t.name,
        pricingMode: "BIDDING",
        recommendedFareKobo: est.totalFareKobo,
        minBidFareKobo: bid.minAllowedKobo
      };
    });

    return { distanceMeters, durationSeconds, items };
  }, [pickup, dropoff, preset]);

  // Query live RYVV API through same-origin rewrite (gracefully falls back if offline)
  useEffect(() => {
    const controller = new AbortController();
    fetch(API_ESTIMATE_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pickup: { lat: pickup.lat, lng: pickup.lng },
        dropoff: { lat: dropoff.lat, lng: dropoff.lng }
      }),
      signal: controller.signal
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            route?: { distanceMeters: number; durationSeconds: number };
            estimates?: EstimateItem[];
          } | null
        ) => {
          if (data?.estimates && data.estimates.length > 0 && data.route) {
            const sorted = [...data.estimates].sort(
              (a, b) => a.recommendedFareKobo - b.recommendedFareKobo
            );
            setLiveEstimates(sorted);
            setLiveRoute(data.route);
            setConnectedLive(true);
          }
        }
      )
      .catch(() => {
        setConnectedLive(false);
        setLiveEstimates(null);
      });

    return () => controller.abort();
  }, [pickup.lat, pickup.lng, dropoff.lat, dropoff.lng]);

  const estimates = liveEstimates ?? fallback.items;
  const route = liveRoute ?? {
    distanceMeters: fallback.distanceMeters,
    durationSeconds: fallback.durationSeconds
  };
  const activeTier = estimates.find((e) => e.code === selectedCode) ?? estimates[0]!;

  const handleCityChange = (nextCity: "lagos" | "abuja") => {
    setCity(nextCity);
    setPickupIdx(0);
    setDropoffIdx(1);
    setLiveEstimates(null);
  };

  return (
    <div className="rounded-container border border-line-subtle bg-elevated p-4 shadow-xl shadow-brand-primary/5 sm:p-5">
      <div className="flex items-center justify-between gap-3 border-b border-line-subtle pb-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-accent">
            Live Fare Preview
          </p>
          <p className="mt-0.5 text-xs text-ink-muted">
            {connectedLive ? "Connected to RYVV live engine" : preset.levyLabel}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Select city"
          className="inline-flex rounded-full border border-line-subtle bg-surface p-1"
        >
          {(["lagos", "abuja"] as const).map((slug) => {
            const active = city === slug;
            return (
              <button
                key={slug}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleCityChange(slug)}
                className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                  active
                    ? "bg-brand-primary text-white shadow-sm"
                    : "text-ink-secondary hover:text-ink-primary"
                }`}
              >
                {CITY_PRESETS[slug].name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Pickup & Dropoff Selectors (Side-by-side on sm+ for compact above-the-fold fit) */}
      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <MapPin className="h-3.5 w-3.5 text-brand-primary" aria-hidden="true" />
            Pickup
          </span>
          <select
            value={pickupIdx}
            onChange={(e) => {
              const next = Number(e.target.value);
              setPickupIdx(next);
              if (next === dropoffIdx) {
                setDropoffIdx((next + 1) % preset.landmarks.length);
              }
            }}
            className="min-h-[44px] w-full truncate rounded-input border border-line-subtle bg-surface px-3 text-sm font-medium text-ink-primary focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/25"
          >
            {preset.landmarks.map((lm, idx) => (
              <option key={lm.label} value={idx}>
                {lm.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <Navigation className="h-3.5 w-3.5 text-brand-sky" aria-hidden="true" />
            Destination
          </span>
          <select
            value={dropoffIdx}
            onChange={(e) => {
              const next = Number(e.target.value);
              setDropoffIdx(next);
              if (next === pickupIdx) {
                setPickupIdx((next + 1) % preset.landmarks.length);
              }
            }}
            className="min-h-[44px] w-full truncate rounded-input border border-line-subtle bg-surface px-3 text-sm font-medium text-ink-primary focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/25"
          >
            {preset.landmarks.map((lm, idx) => (
              <option key={lm.label} value={idx}>
                {lm.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Route Telemetry */}
      <div className="mt-3 flex items-center justify-between rounded-input bg-surface px-3.5 py-2 text-xs text-ink-secondary">
        <span className="inline-flex items-center gap-1.5 tabular-nums font-medium">
          <Clock className="h-3.5 w-3.5 text-ink-accent" aria-hidden="true" />
          ~{Math.max(1, Math.round(route.durationSeconds / 60))} mins ·{" "}
          {(route.distanceMeters / 1000).toFixed(1)} km
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-tint px-2.5 py-0.5 text-[11px] font-semibold text-ink-accent">
          {activeTier.pricingMode === "BIDDING" ? "Fair Bidding Enabled" : "Fixed Instant Fare"}
        </span>
      </div>

      {/* Vehicle Tiers */}
      <div className="mt-3 space-y-2">
        {estimates.map((tier) => {
          const selected = tier.code === activeTier.code;
          return (
            <button
              key={tier.code}
              type="button"
              onClick={() => setSelectedCode(tier.code)}
              className={`flex min-h-[50px] w-full items-center justify-between rounded-card border px-3.5 py-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                selected
                  ? "border-brand-primary bg-tint"
                  : "border-line-subtle bg-surface hover:border-line-strong"
              }`}
            >
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-input ${
                    selected
                      ? "bg-brand-primary text-white"
                      : "bg-elevated text-ink-secondary ring-1 ring-line-subtle"
                  }`}
                >
                  <Car className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold leading-tight text-ink-primary">
                    {tier.name}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {tier.pricingMode === "BIDDING"
                      ? `Offers from ${formatNgnFromKobo(tier.minBidFareKobo)}`
                      : "Guaranteed upfront price"}
                  </p>
                </div>
              </div>
              <span className="font-display text-base font-bold tabular-nums text-ink-primary">
                {formatNgnFromKobo(tier.recommendedFareKobo)}
              </span>
            </button>
          );
        })}
      </div>

      <a
        href="#download"
        className="ryvv-cta-gradient mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold text-white shadow-md shadow-brand-primary/20 transition-transform active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-elevated"
      >
        <span>Book {activeTier.name} in the App</span>
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </a>

      <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-[11px] text-ink-muted">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        4-digit pickup PIN · Cash or instant-refund RYVV Wallet
      </p>
    </div>
  );
}

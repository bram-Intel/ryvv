"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Clock,
  Crosshair,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  Users
} from "lucide-react";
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
  label: string;
  shortName: string;
  avgSpeedMps: number;
  rule: ZonePricingRule;
  landmarks: PresetLandmark[];
}

const CITY_PRESETS: Record<"lagos" | "abuja", CityPreset> = {
  lagos: {
    slug: "lagos",
    label: "Lagos, NG",
    shortName: "Lagos",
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
      { label: "Yaba College of Tech", lat: 6.5173, lng: 3.3746 }
    ]
  },
  abuja: {
    slug: "abuja",
    label: "Abuja, NG",
    shortName: "Abuja",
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

const TIER_VISUALS: Record<
  string,
  { img: string; desc: string; etaMin: number; tag: string; seats: number }
> = {
  ECONOMY: {
    img: "/fleet/go.webp",
    desc: "Everyday city rides",
    etaMin: 2,
    tag: "FAIR BID",
    seats: 4
  },
  COMFORT: {
    img: "/fleet/comfort.webp",
    desc: "Newer AC sedans",
    etaMin: 4,
    tag: "FASTEST",
    seats: 4
  },
  EXECUTIVE: {
    img: "/fleet/executive.webp",
    desc: "Executive & airport",
    etaMin: 5,
    tag: "EXECUTIVE",
    seats: 4
  }
};

type PhoneFilter = "recommended" | "cheaper" | "faster";

export function HeroExperience() {
  const [city, setCity] = useState<"lagos" | "abuja">("lagos");
  const [pickupIdx, setPickupIdx] = useState(0);
  const [dropoffIdx, setDropoffIdx] = useState(1);
  const [selectedCode, setSelectedCode] = useState("ECONOMY");
  const [phoneFilter, setPhoneFilter] = useState<PhoneFilter>("recommended");
  const [bidDeltaKobo, setBidDeltaKobo] = useState(0);
  const [liveEstimates, setLiveEstimates] = useState<EstimateItem[] | null>(null);
  const [liveRoute, setLiveRoute] = useState<{
    distanceMeters: number;
    durationSeconds: number;
  } | null>(null);
  const [connectedLive, setConnectedLive] = useState(false);

  const preset = CITY_PRESETS[city];
  const pickup = preset.landmarks[pickupIdx] ?? preset.landmarks[0]!;
  const dropoff = preset.landmarks[dropoffIdx] ?? preset.landmarks[1]!;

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

  useEffect(() => {
    const controller = new AbortController();
    setBidDeltaKobo(0);
    fetch("/api/v1/trips/estimate", {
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
            setLiveEstimates(
              [...data.estimates].sort((a, b) => a.recommendedFareKobo - b.recommendedFareKobo)
            );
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

  const baseEstimates = liveEstimates ?? fallback.items;
  const displayedEstimates = useMemo(() => {
    const list = [...baseEstimates];
    if (phoneFilter === "faster") {
      return list.sort(
        (a, b) =>
          (TIER_VISUALS[a.code]?.etaMin ?? 5) - (TIER_VISUALS[b.code]?.etaMin ?? 5)
      );
    }
    if (phoneFilter === "cheaper") {
      return list.sort((a, b) => a.recommendedFareKobo - b.recommendedFareKobo);
    }
    return list;
  }, [baseEstimates, phoneFilter]);

  const route = liveRoute ?? {
    distanceMeters: fallback.distanceMeters,
    durationSeconds: fallback.durationSeconds
  };
  const activeTier =
    displayedEstimates.find((e) => e.code === selectedCode) ?? displayedEstimates[0]!;
  const proposedOfferKobo = Math.max(
    activeTier.minBidFareKobo,
    activeTier.recommendedFareKobo + bidDeltaKobo
  );

  const toggleCity = () => {
    const next = city === "lagos" ? "abuja" : "lagos";
    setCity(next);
    setPickupIdx(0);
    setDropoffIdx(1);
    setLiveEstimates(null);
    setBidDeltaKobo(0);
  };

  return (
    <section className="ryvv-hero-atmosphere relative overflow-hidden border-b border-line-subtle lg:min-h-[calc(100svh-4rem)]">
      <div className="mx-auto grid max-w-6xl items-end gap-10 px-4 pt-8 sm:px-6 lg:grid-cols-12 lg:items-center lg:gap-12 lg:pt-6">
        {/* LEFT COLUMN — Uber-inspired Purity & Connected Route Selector */}
        <div className="pb-6 lg:col-span-6 lg:pb-10">
          {/* City Anchor Bar (Uber style) */}
          <div className="flex flex-wrap items-center gap-3 text-sm font-medium">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink-primary">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ryvv-radar absolute inline-flex h-full w-full rounded-full bg-brand-sky" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand-primary" />
              </span>
              {preset.label}
            </span>
            <button
              type="button"
              onClick={toggleCity}
              className="text-xs font-semibold text-ink-accent underline decoration-brand-primary/40 underline-offset-4 transition-colors hover:decoration-brand-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
            >
              Switch to {city === "lagos" ? "Abuja" : "Lagos"}
            </button>
            {connectedLive && (
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                Live Engine
              </span>
            )}
          </div>

          {/* Monumental Display Headline with Custom Animated Blue Velocity Sweep */}
          <h1 className="mt-4 font-display text-4xl font-extrabold tracking-tight text-ink-primary sm:text-5xl lg:text-[54px] lg:leading-[1.04]">
            Go anywhere{" "}
            <span className="relative inline-block">
              <span className="bg-gradient-to-r from-[#0B4FD9] to-[#18A0FB] bg-clip-text text-transparent">
                faster.
              </span>
              <svg
                viewBox="0 0 210 14"
                fill="none"
                className="pointer-events-none absolute -bottom-1.5 left-0 w-full"
                aria-hidden="true"
              >
                <path
                  d="M3 10 C55 2, 145 2, 207 9"
                  stroke="url(#ryvvSweep)"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  className="animate-ryvv-underline"
                />
                <defs>
                  <linearGradient id="ryvvSweep" x1="0" y1="0" x2="210" y2="0" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#0B4FD9" />
                    <stop offset="1" stopColor="#18A0FB" />
                  </linearGradient>
                </defs>
              </svg>
            </span>
          </h1>

          <p className="mt-4 max-w-lg text-sm leading-relaxed text-ink-secondary sm:text-base">
            Name your fair fare or ride upfront across Lagos and Abuja — with state-vetted drivers,
            4-digit pickup PINs, and instant-refund wallets.
          </p>

          {/* Timing & Mode Pill */}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-line-subtle bg-surface px-3.5 text-xs font-semibold text-ink-primary">
              <Clock className="h-3.5 w-3.5 text-brand-primary" aria-hidden="true" />
              Pickup now · ~{Math.max(1, Math.round(route.durationSeconds / 60))} mins (
              {(route.distanceMeters / 1000).toFixed(1)} km)
            </span>
            <span className="inline-flex min-h-[36px] items-center rounded-full bg-tint px-3 text-xs font-semibold text-ink-accent">
              {activeTier.pricingMode === "BIDDING" ? "Fair Bidding Active" : "Upfront Fixed Fare"}
            </span>
          </div>

          {/* Uber-Style Connected Pickup -> Dropoff Route Stack */}
          <div className="relative mt-4 max-w-md space-y-2.5">
            {/* Vertical Connecting Route Line */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-[26px] left-[21px] top-[26px] z-10 w-[2px] bg-gradient-to-b from-brand-primary via-brand-sky to-ink-primary dark:to-white"
            />

            {/* Pickup Input */}
            <div className="relative flex items-center rounded-input border border-line-subtle bg-surface px-3.5 transition-colors focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-brand-primary/20">
              <span
                aria-hidden="true"
                className="z-20 mr-3 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-[3px] border-brand-primary bg-canvas"
              />
              <label className="sr-only" htmlFor="hero-pickup">
                Pickup location
              </label>
              <select
                id="hero-pickup"
                value={pickupIdx}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setPickupIdx(next);
                  if (next === dropoffIdx) {
                    setDropoffIdx((next + 1) % preset.landmarks.length);
                  }
                }}
                className="min-h-[48px] w-full appearance-none bg-transparent pr-8 text-sm font-medium text-ink-primary focus:outline-none"
              >
                {preset.landmarks.map((lm, idx) => (
                  <option key={lm.label} value={idx} className="bg-elevated text-ink-primary">
                    {lm.label}
                  </option>
                ))}
              </select>
              <Crosshair
                className="pointer-events-none absolute right-3.5 h-4 w-4 text-ink-muted"
                aria-hidden="true"
              />
            </div>

            {/* Dropoff Input */}
            <div className="relative flex items-center rounded-input border border-line-subtle bg-surface px-3.5 transition-colors focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-brand-primary/20">
              <span
                aria-hidden="true"
                className="z-20 mr-3 h-3 w-3 shrink-0 rounded-[3px] bg-ink-primary dark:bg-white"
              />
              <label className="sr-only" htmlFor="hero-dropoff">
                Dropoff location
              </label>
              <select
                id="hero-dropoff"
                value={dropoffIdx}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setDropoffIdx(next);
                  if (next === pickupIdx) {
                    setPickupIdx((next + 1) % preset.landmarks.length);
                  }
                }}
                className="min-h-[48px] w-full appearance-none bg-transparent pr-8 text-sm font-medium text-ink-primary focus:outline-none"
              >
                {preset.landmarks.map((lm, idx) => (
                  <option key={lm.label} value={idx} className="bg-elevated text-ink-primary">
                    {lm.label}
                  </option>
                ))}
              </select>
              <MapPin
                className="pointer-events-none absolute right-3.5 h-4 w-4 text-brand-sky"
                aria-hidden="true"
              />
            </div>
          </div>

          {/* Primary Actions */}
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <a
              href="#download"
              className="ryvv-cta-gradient inline-flex min-h-[48px] items-center gap-2 rounded-full px-7 text-sm font-semibold text-white shadow-lg shadow-brand-primary/25 transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
            >
              <span>Book {activeTier.name}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <a
              href="#drive"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-ink-primary underline decoration-line-strong underline-offset-4 transition-colors hover:text-ink-accent hover:decoration-brand-primary"
            >
              <span>Drive &amp; earn with RYVV</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* RIGHT COLUMN — Bolt-Inspired Interactive Mobile Device Peek */}
        <div className="animate-ryvv-peek flex justify-center lg:col-span-6 lg:justify-end lg:self-end">
          <div className="relative w-full max-w-[395px] rounded-t-[44px] border-x-[7px] border-t-[7px] border-[#0B4FD9]/80 bg-[#071022] px-2.5 pt-2.5 shadow-[0_-18px_60px_-15px_rgba(11,79,217,0.35)]">
            {/* Inner Phone Screen */}
            <div className="overflow-hidden rounded-t-[34px] bg-elevated pb-5">
              {/* iOS Status Bar + Dynamic Island */}
              <div className="flex items-center justify-between bg-surface/80 px-6 pb-2 pt-3 text-[11px] font-bold text-ink-primary">
                <span className="tabular-nums">9:41</span>
                <span
                  aria-hidden="true"
                  className="h-4 w-20 rounded-full bg-[#040814] ring-1 ring-white/10"
                />
                <span className="flex items-center gap-1 text-[10px] font-semibold text-ink-muted">
                  5G
                </span>
              </div>

              {/* Sheet Drag Handle */}
              <div className="flex justify-center pt-2">
                <span className="h-1 w-10 rounded-full bg-line-strong" aria-hidden="true" />
              </div>

              {/* Bolt-style Filter Pills (Recommended | Faster | Cheaper) */}
              <div className="mt-3 flex items-center gap-1.5 px-4">
                {(
                  [
                    { id: "recommended", label: "Recommended" },
                    { id: "faster", label: "Faster" },
                    { id: "cheaper", label: "Cheaper" }
                  ] as const
                ).map((tab) => {
                  const active = phoneFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPhoneFilter(tab.id)}
                      className={`min-h-[34px] rounded-full px-3 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                        active
                          ? "border border-brand-primary bg-tint text-ink-accent"
                          : "border border-transparent bg-surface text-ink-secondary hover:text-ink-primary"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Vehicle Tier List with Bespoke 3D Transparent WebP Cars */}
              <div className="mt-3 space-y-2 px-4">
                {displayedEstimates.map((tier) => {
                  const selected = tier.code === activeTier.code;
                  const vis = TIER_VISUALS[tier.code] ?? TIER_VISUALS.ECONOMY!;
                  return (
                    <button
                      key={tier.code}
                      type="button"
                      onClick={() => {
                        setSelectedCode(tier.code);
                        setBidDeltaKobo(0);
                      }}
                      className={`group flex w-full items-center justify-between gap-2 rounded-card border p-2.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                        selected
                          ? "border-brand-primary bg-tint shadow-sm"
                          : "border-line-subtle bg-surface/60 hover:border-line-strong"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="relative h-12 w-16 shrink-0">
                          <Image
                            src={vis.img}
                            alt={tier.name}
                            width={128}
                            height={92}
                            priority
                            className={`h-full w-full object-contain transition-transform duration-300 group-hover:scale-105 ${
                              selected ? "scale-105" : ""
                            }`}
                          />
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-display text-sm font-bold text-ink-primary">
                              {tier.name}
                            </span>
                            <span className="rounded bg-brand-primary px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white">
                              {vis.tag}
                            </span>
                          </div>
                          <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-muted">
                            <span>{vis.etaMin} min</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-0.5">
                              <Users className="h-3 w-3" aria-hidden="true" />
                              {vis.seats}
                            </span>
                            <span>·</span>
                            <span>{vis.desc}</span>
                          </p>
                        </div>
                      </div>

                      <div className="text-right">
                        <p className="font-display text-sm font-extrabold tabular-nums text-ink-primary">
                          {formatNgnFromKobo(tier.recommendedFareKobo)}
                        </p>
                        <p className="text-[11px] tabular-nums text-ink-muted">
                          min {formatNgnFromKobo(tier.minBidFareKobo)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Interactive Fair-Offer Bar inside the Peeking Phone */}
              <div className="mx-4 mt-3 flex items-center justify-between rounded-card border border-line-brand bg-surface px-3 py-2">
                <div>
                  <p className="text-[11px] font-semibold text-ink-muted">
                    {activeTier.pricingMode === "BIDDING" ? "Your Fair Offer" : "Upfront Fixed Price"}
                  </p>
                  <p className="font-display text-base font-extrabold tabular-nums text-ink-accent">
                    {formatNgnFromKobo(proposedOfferKobo)}
                  </p>
                </div>

                {activeTier.pricingMode === "BIDDING" ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="Decrease offer by 200 Naira"
                      onClick={() =>
                        setBidDeltaKobo((prev) =>
                          Math.max(activeTier.minBidFareKobo - activeTier.recommendedFareKobo, prev - 20_000)
                        )
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-line-strong bg-elevated text-ink-primary transition-colors hover:border-brand-primary hover:text-ink-accent"
                    >
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Increase offer by 200 Naira"
                      onClick={() => setBidDeltaKobo((prev) => prev + 20_000)}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-primary text-white transition-colors hover:bg-brand-hover"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    Locked
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

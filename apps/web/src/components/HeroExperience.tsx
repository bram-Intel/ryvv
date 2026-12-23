"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpDown,
  Clock,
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
import { LocationPicker, type LandmarkOption } from "./LocationPicker";

interface CityPreset {
  slug: "lagos" | "abuja";
  label: string;
  shortName: string;
  avgSpeedMps: number;
  rule: ZonePricingRule;
  landmarks: LandmarkOption[];
}

const CITY_PRESETS: Record<"lagos" | "abuja", CityPreset> = {
  lagos: {
    slug: "lagos",
    label: "Lagos",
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
      { label: "Lekki Phase 1 Gate", area: "Admiralty Way · Island", lat: 6.4474, lng: 3.4723 },
      { label: "Victoria Island (Adeola Odeku)", area: "Business District · Island", lat: 6.4281, lng: 3.4219 },
      { label: "MMIA Airport, Ikeja", area: "International Terminal · Mainland", lat: 6.5774, lng: 3.3212 },
      { label: "Ikeja City Mall", area: "Alausa · Mainland", lat: 6.6143, lng: 3.3581 },
      { label: "Yaba College of Tech", area: "Herbert Macaulay · Mainland", lat: 6.5173, lng: 3.3746 }
    ]
  },
  abuja: {
    slug: "abuja",
    label: "Abuja (Planned)",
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
      { label: "Wuse II (Adetokunbo Ademola)", area: "Central Business · FCT", lat: 9.0765, lng: 7.4796 },
      { label: "Jabi Lake Mall", area: "Bala Sokoto Way · Jabi", lat: 9.0764, lng: 7.4254 },
      { label: "Nnamdi Azikiwe Airport", area: "Airport Road · FCT", lat: 9.0068, lng: 7.2632 },
      { label: "Maitama District", area: "Aguiyi Ironsi · Maitama", lat: 9.0882, lng: 7.4934 },
      { label: "Garki Area 11", area: "Ahmadu Bello Way · Garki", lat: 9.0355, lng: 7.5036 }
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
  { img: string; desc: string; etaMin: number; tag: string; seats: number; launchLive: boolean }
> = {
  ECONOMY: {
    img: "/fleet/go.webp",
    desc: "Everyday rides",
    etaMin: 2,
    tag: "LAUNCH TIER",
    seats: 4,
    launchLive: true
  },
  COMFORT: {
    img: "/fleet/comfort.webp",
    desc: "AC sedans · Planned",
    etaMin: 4,
    tag: "PLANNED",
    seats: 4,
    launchLive: false
  },
  EXECUTIVE: {
    img: "/fleet/executive.webp",
    desc: "Executive · Planned",
    etaMin: 5,
    tag: "PLANNED",
    seats: 4,
    launchLive: false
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
          }
        }
      )
      .catch(() => {
        setLiveEstimates(null);
      });

    return () => controller.abort();
  }, [pickup.lat, pickup.lng, dropoff.lat, dropoff.lng]);

  const baseEstimates = liveEstimates ?? fallback.items;
  const displayedEstimates = useMemo(() => {
    const list = [...baseEstimates];
    if (phoneFilter === "faster") {
      return list.sort(
        (a, b) => (TIER_VISUALS[a.code]?.etaMin ?? 5) - (TIER_VISUALS[b.code]?.etaMin ?? 5)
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

  const handleCitySelect = (next: "lagos" | "abuja") => {
    if (next === city) return;
    setCity(next);
    setPickupIdx(0);
    setDropoffIdx(1);
    setLiveEstimates(null);
    setBidDeltaKobo(0);
  };

  const swapLocations = () => {
    setPickupIdx(dropoffIdx);
    setDropoffIdx(pickupIdx);
  };

  return (
    <section className="ryvv-hero-atmosphere relative flex overflow-x-clip border-b border-line-subtle lg:min-h-[calc(100svh-4rem)]">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-4 pt-6 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:pt-8">
        {/* LEFT COLUMN — Signature RYVV Velocity Planner (Centered Vertically) */}
        <div className="flex min-w-0 flex-col justify-center pb-2 lg:col-span-6 lg:pb-12">
          {/* RYVV Dual-City Selector */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="tablist"
              aria-label="Select operating city"
              className="inline-flex items-center rounded-full border border-line-brand bg-elevated p-1 shadow-sm"
            >
              {(["lagos", "abuja"] as const).map((slug) => {
                const isActive = city === slug;
                return (
                  <button
                    key={slug}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleCitySelect(slug)}
                    className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                      isActive
                        ? "bg-brand-primary text-white shadow-sm"
                        : "text-ink-secondary hover:text-ink-primary"
                    }`}
                  >
                    {isActive && (
                      <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
                    )}
                    {CITY_PRESETS[slug].label}
                  </button>
                );
              })}
            </div>

            <span className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-tint px-3 text-xs font-semibold text-ink-accent">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              ~{Math.max(1, Math.round(route.durationSeconds / 60))} mins ·{" "}
              {(route.distanceMeters / 1000).toFixed(1)} km
            </span>
          </div>

          {/* RYVV Original Monumental Headline */}
          <h1 className="mt-5 font-display text-4xl font-extrabold tracking-tight text-ink-primary sm:text-5xl lg:text-[52px] lg:leading-[1.05]">
            Your city, at your{" "}
            <span className="relative inline-block">
              <span className="bg-gradient-to-r from-[#0B4FD9] to-[#18A0FB] bg-clip-text text-transparent">
                velocity.
              </span>
              <svg
                viewBox="0 0 220 14"
                fill="none"
                className="pointer-events-none absolute -bottom-1.5 left-0 w-full"
                aria-hidden="true"
              >
                <path
                  d="M3 10 C55 2, 155 2, 217 9"
                  stroke="url(#ryvvSweep)"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  className="animate-ryvv-underline"
                />
                <defs>
                  <linearGradient
                    id="ryvvSweep"
                    x1="0"
                    y1="0"
                    x2="220"
                    y2="0"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop stopColor="#0B4FD9" />
                    <stop offset="1" stopColor="#18A0FB" />
                  </linearGradient>
                </defs>
              </svg>
            </span>
          </h1>

          <p className="mt-4 max-w-lg text-sm leading-relaxed text-ink-secondary sm:text-base">
            Launching first in <strong className="font-semibold text-ink-primary">Lagos</strong>{" "}
            with Abuja planned — set a fair fare or ride upfront with structured driver onboarding,
            4-digit pickup PINs, and transparent Cash or Paystack payments.
          </p>

          {city === "abuja" && (
            <p className="mt-2.5 inline-flex w-fit items-center gap-1.5 rounded-full border border-line-brand bg-tint px-3 py-1 text-xs font-semibold text-ink-accent">
              Abuja expansion preview · Launching after Lagos commercial rollout
            </p>
          )}

          {/* Bespoke RYVV Unified Route Card with Custom LocationPicker Popovers & Swap Button */}
          <div className="relative mt-6 max-w-md rounded-card border border-line-strong bg-elevated p-2 shadow-xl shadow-brand-primary/5">
            {/* Subtle Electric-Blue Vertical Route Rail inside the RYVV Card */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-[34px] left-[28px] top-[34px] z-10 w-[2px] bg-gradient-to-b from-[#0B4FD9] to-[#18A0FB]"
            />

            <LocationPicker
              id="ryvv-pickup-picker"
              tag="PICKUP"
              valueIndex={pickupIdx}
              options={preset.landmarks}
              onChange={(next) => {
                setPickupIdx(next);
                if (next === dropoffIdx) {
                  setDropoffIdx((next + 1) % preset.landmarks.length);
                }
              }}
            />

            <div className="relative my-0.5 flex items-center pl-10 pr-2">
              <div className="h-px flex-1 bg-line-subtle" />
              <button
                type="button"
                onClick={swapLocations}
                aria-label="Swap pickup and destination"
                className="ml-2 inline-flex h-8 w-8 items-center justify-center rounded-full border border-line-subtle bg-surface text-ink-secondary transition-all hover:border-brand-primary hover:text-ink-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
              >
                <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <LocationPicker
              id="ryvv-dropoff-picker"
              tag="DROPOFF"
              valueIndex={dropoffIdx}
              options={preset.landmarks}
              onChange={(next) => {
                setDropoffIdx(next);
                if (next === pickupIdx) {
                  setPickupIdx((next + 1) % preset.landmarks.length);
                }
              }}
            />
          </div>

          {/* Primary Actions */}
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <a
              href="/early-access?role=rider"
              className="ryvv-cta-gradient inline-flex min-h-[48px] items-center gap-2 rounded-full px-7 text-sm font-semibold text-white shadow-lg shadow-brand-primary/25 transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
            >
              <span>Join Early Access</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <a
              href="/early-access?role=driver"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-ink-primary underline decoration-line-strong underline-offset-4 transition-colors hover:text-ink-accent hover:decoration-brand-primary"
            >
              <span>Register to drive with RYVV</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
          <p className="mt-3 text-xs text-ink-muted">
            Interactive fare demonstration only — live commercial bookings open after Lagos launch
            authorization.
          </p>
        </div>

        {/* RIGHT COLUMN — Interactive Mobile Device Peek Seated Flush on Hero Bottom */}
        <div className="animate-ryvv-peek flex min-w-0 justify-center self-end lg:col-span-6 lg:justify-end">
          <div className="relative w-full max-w-full rounded-t-[36px] border-x-[5px] border-t-[5px] border-[#0B4FD9]/85 bg-[#071022] px-2 pt-2 shadow-[0_-18px_60px_-15px_rgba(11,79,217,0.35)] sm:max-w-[405px] sm:rounded-t-[44px] sm:border-x-[7px] sm:border-t-[7px] sm:px-2.5 sm:pt-2.5">
            <div className="overflow-hidden rounded-t-[28px] bg-elevated pb-5 sm:rounded-t-[34px] sm:pb-6">
              {/* iOS Status Bar + Dynamic Island */}
              <div className="flex items-center justify-between bg-surface/80 px-5 pb-2 pt-2.5 text-[11px] font-bold text-ink-primary sm:px-6 sm:pt-3">
                <span className="tabular-nums">9:41</span>
                <span
                  aria-hidden="true"
                  className="h-3.5 w-16 rounded-full bg-[#040814] ring-1 ring-white/10 sm:h-4 sm:w-20"
                />
                <span className="text-[10px] font-semibold text-ink-muted">5G</span>
              </div>

              <div className="flex flex-col items-center gap-1.5 pt-2">
                <span className="h-1 w-10 rounded-full bg-line-strong" aria-hidden="true" />
                <span className="rounded-full bg-tint px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ink-accent">
                  Fare Estimator Demo
                </span>
              </div>

              {/* Filter Pills */}
              <div className="mt-3 flex items-center gap-1.5 px-3 sm:px-4">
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
                      className={`min-h-[34px] whitespace-nowrap rounded-full px-2.5 text-[11px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary sm:px-3 sm:text-xs ${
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

              {/* 3D Fleet Tier Rows (Zero overflow on 360px–375px mobile screens) */}
              <div className="mt-3 space-y-2 px-3 sm:px-4">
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
                      className={`group flex w-full items-center justify-between gap-2 rounded-card border p-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary sm:p-2.5 ${
                        selected
                          ? "border-brand-primary bg-tint shadow-sm"
                          : "border-line-subtle bg-surface/60 hover:border-line-strong"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
                        <div className="relative h-10 w-12 shrink-0 sm:h-12 sm:w-16">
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
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1 sm:flex-nowrap sm:gap-1.5">
                            <span className="truncate font-display text-[13px] font-bold text-ink-primary sm:text-sm">
                              {tier.name}
                            </span>
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${
                                vis.launchLive
                                  ? "bg-brand-primary text-white"
                                  : "bg-surface text-ink-muted ring-1 ring-line-subtle"
                              }`}
                            >
                              {vis.tag}
                            </span>
                          </div>
                          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-muted sm:gap-1.5">
                            <span className="whitespace-nowrap">{vis.etaMin} min</span>
                            <span>·</span>
                            <span className="inline-flex shrink-0 items-center gap-0.5">
                              <Users className="h-3 w-3" aria-hidden="true" />
                              {vis.seats}
                            </span>
                            <span className="hidden sm:inline">·</span>
                            <span className="hidden truncate sm:inline">{vis.desc}</span>
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="whitespace-nowrap font-display text-[13px] font-extrabold tabular-nums text-ink-primary sm:text-sm">
                          {formatNgnFromKobo(tier.recommendedFareKobo)}
                        </p>
                        <p className="whitespace-nowrap text-[10px] tabular-nums text-ink-muted sm:text-[11px]">
                          min {formatNgnFromKobo(tier.minBidFareKobo)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Interactive Fair-Offer Bar */}
              <div className="mx-3 mt-3 flex items-center justify-between rounded-card border border-line-brand bg-surface px-3 py-2.5 sm:mx-4 sm:px-3.5">
                <div>
                  <p className="text-[11px] font-semibold text-ink-muted">
                    {activeTier.pricingMode === "BIDDING"
                      ? `Demo Offer · ${activeTier.name}`
                      : `Illustrative Fare · ${activeTier.name}`}
                  </p>
                  <p className="font-display text-base font-extrabold tabular-nums text-ink-accent">
                    {formatNgnFromKobo(proposedOfferKobo)}
                  </p>
                </div>

                {activeTier.pricingMode === "BIDDING" ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Decrease offer by 200 Naira"
                      onClick={() =>
                        setBidDeltaKobo((prev) =>
                          Math.max(
                            activeTier.minBidFareKobo - activeTier.recommendedFareKobo,
                            prev - 20_000
                          )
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

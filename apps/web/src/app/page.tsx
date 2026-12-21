import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Car,
  Check,
  Lock,
  Package,
  Plane,
  Radio,
  ShieldCheck,
  Truck,
  Wallet
} from "lucide-react";
import { RYVV_BRAND } from "@ryvv/ui-tokens";
import { FareEstimatorCard } from "@/components/FareEstimatorCard";
import { SiteHeader } from "@/components/SiteHeader";

const PILLAR_ICONS = {
  RIDE: Car,
  DELIVERY: Package,
  FLIGHTS: Plane,
  LOGISTICS: Truck
} as const;

export default function HomePage() {
  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      <SiteHeader />

      <main>
        {/* 1. HERO — Above-the-Fold Calibrated Asymmetric Split with Live Fare Estimator */}
        <section className="ryvv-runway-bg border-b border-line-subtle lg:flex lg:min-h-[calc(100svh-4rem)] lg:items-center">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:py-8">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-line-brand bg-tint px-3.5 py-1 text-xs font-semibold text-ink-accent">
                <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                Launching in Lagos &amp; Abuja
              </div>

              <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-ink-primary sm:text-4xl lg:text-[46px] lg:leading-[1.06]">
                {RYVV_BRAND.heroHeadline}{" "}
                <span className="bg-gradient-to-r from-[#0B4FD9] to-[#18A0FB] bg-clip-text text-transparent">
                  {RYVV_BRAND.heroSubline}
                </span>
              </h1>

              <p className="mt-4 max-w-xl text-sm leading-relaxed text-ink-secondary sm:text-base">
                Everyday city rides built for Lagos and Abuja — with verified drivers, fair bidding
                or upfront fares, 4-digit pickup PIN security, and zero card-hold headaches.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href="#download"
                  className="ryvv-cta-gradient inline-flex min-h-[46px] items-center gap-2 rounded-full px-6 text-sm font-semibold text-white shadow-lg shadow-brand-primary/25 transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                >
                  <span>Get Started</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
                <a
                  href="#drive"
                  className="inline-flex min-h-[46px] items-center rounded-full border border-line-strong bg-elevated px-6 text-sm font-semibold text-ink-primary transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                >
                  Drive with RYVV
                </a>
              </div>

              <dl className="mt-7 grid max-w-lg grid-cols-3 gap-4 border-t border-line-subtle pt-5">
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Verification</dt>
                  <dd className="mt-1 font-display text-sm font-bold text-ink-primary">
                    State KYC Vetted
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Payments</dt>
                  <dd className="mt-1 font-display text-sm font-bold text-ink-primary">
                    Cash &amp; Wallet
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Safety</dt>
                  <dd className="mt-1 font-display text-sm font-bold text-ink-primary">
                    PIN + Live Share
                  </dd>
                </div>
              </dl>
            </div>

            <div className="lg:col-span-6">
              <FareEstimatorCard />
            </div>
          </div>
        </section>

        {/* 2. THE RYVV STANDARD — Three Concrete Engineering Guarantees */}
        <section id="ride" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-ink-accent">
              RYVV Ride Standard
            </p>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-ink-primary sm:text-4xl">
              Engineered for real Nigerian roads.
            </h2>
            <p className="mt-3 text-base text-ink-secondary">
              No surprise surges, no unverified drivers, and no stalled bank reversals when plans
              change.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            <article className="rounded-card border border-line-subtle bg-surface p-6">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-input bg-tint text-ink-accent">
                <Wallet className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-5 font-display text-lg font-bold text-ink-primary">
                Fair Bidding &amp; Instant Refunds
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                Propose your fare and compare live driver offers, or ride on guaranteed upfront
                pricing. Pay cash or use RYVV Wallet with instant cancellation refunds.
              </p>
            </article>

            <article className="rounded-card border border-line-subtle bg-surface p-6">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-input bg-tint text-ink-accent">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-5 font-display text-lg font-bold text-ink-primary">
                Automated Regulatory Compliance
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                Every driver submits verified ID, license, vehicle papers, and state permits.
                Expired insurance or certifications automatically pause dispatch until renewed.
              </p>
            </article>

            <article className="rounded-card border border-line-subtle bg-surface p-6">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-input bg-tint text-ink-accent">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-5 font-display text-lg font-bold text-ink-primary">
                Pickup PIN, Live Share &amp; SOS
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                Confirm your driver with a 4-digit pickup PIN, share your live route to WhatsApp in
                one tap, and reach our 24/7 response team directly from the ride screen.
              </p>
            </article>
          </div>
        </section>

        {/* 3. MULTI-SERVICE ECOSYSTEM — Ride Live; Delivery, Flights & Logistics Coming Soon */}
        <section id="ecosystem" className="border-y border-line-subtle bg-surface py-16 lg:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-xl">
                <p className="text-xs font-semibold uppercase tracking-widest text-ink-accent">
                  One Ecosystem
                </p>
                <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-ink-primary sm:text-4xl">
                  More than just a ride.
                </h2>
              </div>
              <p className="text-sm text-ink-muted">
                Starting with RYVV Ride — expanding seamlessly inside the same account.
              </p>
            </div>

            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {RYVV_BRAND.modules.map((mod) => {
                const Icon = PILLAR_ICONS[mod.key];
                return (
                  <div
                    key={mod.key}
                    className={`flex flex-col justify-between rounded-card border p-6 ${
                      mod.live
                        ? "border-brand-primary/40 bg-elevated shadow-sm"
                        : "border-line-subtle bg-canvas/60"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex h-10 w-10 items-center justify-center rounded-input ${
                            mod.live
                              ? "bg-brand-primary text-white"
                              : "bg-surface text-ink-muted ring-1 ring-line-subtle"
                          }`}
                        >
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            mod.live
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-surface text-ink-muted ring-1 ring-line-subtle"
                          }`}
                        >
                          {mod.live ? "Live Now" : "Coming Soon"}
                        </span>
                      </div>

                      <h3 className="mt-5 font-display text-base font-bold text-ink-primary">
                        {mod.label}
                      </h3>
                      <p className="mt-1.5 text-sm text-ink-secondary">{mod.subtitle}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4. DRIVE WITH RYVV & DOWNLOAD — Midnight Runway Anchor Band */}
        <section id="drive" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <div
            id="download"
            className="relative overflow-hidden rounded-container bg-[#040814] px-6 py-12 text-white shadow-2xl sm:px-12 lg:py-16"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage:
                  "radial-gradient(560px 360px at 0% 0%, rgba(11, 79, 217, 0.42), transparent 70%), radial-gradient(560px 360px at 100% 100%, rgba(24, 160, 251, 0.25), transparent 70%)"
              }}
            />

            <div className="relative grid items-center gap-10 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <p className="text-xs font-semibold uppercase tracking-widest text-[#38BDF8]">
                  RYVV Rider &amp; RYVV Driver
                </p>
                <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                  Move smarter across Lagos &amp; Abuja.
                </h2>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                  Two dedicated apps — a lightweight Rider app and a battery-friendly Driver app
                  with transparent 15% commission and instant Paystack settlement.
                </p>

                <ul className="mt-6 grid gap-2.5 text-sm text-slate-200 sm:grid-cols-2">
                  {[
                    "WhatsApp, SMS & Email OTP sign-in",
                    "Dedicated Driver app (night dark mode)",
                    "Instant Paystack commission settlement",
                    "Real-time WhatsApp trip tracking links"
                  ].map((item) => (
                    <li key={item} className="flex items-center gap-2">
                      <Check className="h-4 w-4 shrink-0 text-[#38BDF8]" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-8 flex flex-wrap gap-3">
                  <a
                    href="#ride"
                    className="ryvv-cta-gradient inline-flex min-h-[48px] items-center gap-2 rounded-full px-6 text-sm font-semibold text-white transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#040814]"
                  >
                    <span>Download on iOS &amp; Android</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </a>
                  <Link
                    href="/track/demo-lagos-ride"
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-white/20 bg-white/5 px-6 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                  >
                    <Radio className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    <span>Preview Live Trip Share</span>
                  </Link>
                </div>
              </div>

              <div className="flex justify-center lg:col-span-5 lg:justify-end">
                <div className="flex w-full max-w-xs flex-col items-center rounded-container border border-white/10 bg-[#0A1224]/90 p-7 text-center backdrop-blur">
                  <div className="flex h-24 w-24 items-center justify-center rounded-card bg-white p-2.5 shadow-lg">
                    <Image
                      src="/ryvv-logo.png"
                      alt="RYVV Official App Icon"
                      width={88}
                      height={88}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <p className="mt-4 font-display text-xl font-extrabold text-white">
                    {RYVV_BRAND.name}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#38BDF8]">{RYVV_BRAND.tagline}</p>
                  <p className="mt-4 text-xs text-slate-400">
                    iOS App Store &amp; Google Play Store
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line-subtle bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-10 sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-input bg-white p-1 ring-1 ring-black/5">
              <Image
                src="/ryvv-logo.png"
                alt="RYVV"
                width={32}
                height={32}
                className="h-full w-full object-contain"
              />
            </span>
            <div>
              <p className="font-display text-sm font-bold text-ink-primary">{RYVV_BRAND.name}</p>
              <p className="text-xs text-ink-muted">{RYVV_BRAND.tagline}</p>
            </div>
          </div>

          <p className="text-xs text-ink-muted">
            © {new Date().getFullYear()} RYVV Mobility. Operating in Lagos &amp; Abuja.
          </p>
        </div>
      </footer>
    </div>
  );
}

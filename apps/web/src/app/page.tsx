import Image from "next/image";
import Link from "next/link";
import { ChevronRight, Radio } from "lucide-react";
import { RYVV_BRAND } from "@ryvv/ui-tokens";
import {
  AirportIntercityIllustration,
  CityRidesIllustration,
  SafetyShieldIllustration
} from "@/components/EditorialIllustrations";
import { HeroExperience } from "@/components/HeroExperience";
import { Reveal } from "@/components/Reveal";
import { SiteHeader } from "@/components/SiteHeader";
import { StoreBadges } from "@/components/StoreBadges";
import { VelocityCutoutBand } from "@/components/VelocityCutoutBand";

export default function HomePage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-canvas text-ink-primary">
      <SiteHeader />

      <main>
        {/* 1. HERO — Uber Connected Route Input + Bolt Interactive Peeking iPhone */}
        <HeroExperience />

        {/* 2. EDITORIAL SERVICE CARDS — inDrive-inspired Ink + Kinetic Blue Slash Artistry */}
        <section id="ride" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <Reveal>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-xl">
                <p className="text-xs font-bold uppercase tracking-widest text-ink-accent">
                  Built for Real Journeys
                </p>
                <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-ink-primary sm:text-4xl">
                  Your ride, your rules.
                </h2>
              </div>
              <p className="max-w-sm text-sm text-ink-muted">
                Designed around how Lagos actually moves — transparent fare options, structured
                onboarding, and built-in trip safety, with Abuja planned next.
              </p>
            </div>
          </Reveal>

          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            {/* Editorial Card 1: City Rides */}
            <Reveal delayMs={60}>
              <article className="group flex h-full flex-col justify-between gap-6 rounded-container border border-line-subtle bg-surface p-6 transition-all hover:border-brand-primary/40 hover:shadow-xl hover:shadow-brand-primary/5 sm:flex-row sm:items-center sm:p-8">
                <div className="flex justify-center transition-transform duration-500 group-hover:-translate-y-1">
                  <CityRidesIllustration />
                </div>
                <div className="flex-1">
                  <h3 className="font-display text-2xl font-extrabold tracking-tight text-ink-primary">
                    City rides
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                    Launching first with RYVV Go across Lekki, VI, Ikeja, and Yaba — with Abuja
                    planned for Phase 2 expansion.
                  </p>
                  <ul className="mt-5 space-y-2.5 text-sm font-bold text-ink-primary">
                    <li>
                      <Link
                        href="/early-access?role=rider"
                        className="inline-flex items-center gap-1 transition-colors hover:text-ink-accent"
                      >
                        For Passengers <ChevronRight className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                      </Link>
                    </li>
                    <li>
                      <Link
                        href="/early-access?role=driver"
                        className="inline-flex items-center gap-1 transition-colors hover:text-ink-accent"
                      >
                        For Drivers <ChevronRight className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                      </Link>
                    </li>
                    <li>
                      <Link
                        href="/early-access?role=fleet"
                        className="inline-flex items-center gap-1 transition-colors hover:text-ink-accent"
                      >
                        For Fleet Owners <ChevronRight className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                      </Link>
                    </li>
                  </ul>
                </div>
              </article>
            </Reveal>

            {/* Editorial Card 2: Airport & Executive */}
            <Reveal delayMs={140}>
              <article className="group flex h-full flex-col justify-between gap-6 rounded-container border border-line-subtle bg-surface p-6 transition-all hover:border-brand-primary/40 hover:shadow-xl hover:shadow-brand-primary/5 sm:flex-row sm:items-center sm:p-8">
                <div className="flex justify-center transition-transform duration-500 group-hover:-translate-y-1">
                  <AirportIntercityIllustration />
                </div>
                <div className="flex-1">
                  <h3 className="font-display text-2xl font-extrabold tracking-tight text-ink-primary">
                    Airport &amp; Planned Tiers
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                    Seamless MMIA Lagos pickups launching alongside RYVV Go, with Comfort,
                    Executive, and Abuja routes planned as we scale.
                  </p>
                  <ul className="mt-5 space-y-2.5 text-sm font-bold text-ink-primary">
                    <li>
                      <Link
                        href="/early-access?role=rider"
                        className="inline-flex items-center gap-1 transition-colors hover:text-ink-accent"
                      >
                        Join Rider Waitlist <ChevronRight className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                      </Link>
                    </li>
                    <li>
                      <a
                        href="#ecosystem"
                        className="inline-flex items-center gap-1 transition-colors hover:text-ink-accent"
                      >
                        View Planned Categories{" "}
                        <ChevronRight className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                      </a>
                    </li>
                  </ul>
                </div>
              </article>
            </Reveal>
          </div>

          {/* Wide Safety Feature Strip (Breaks the 2-column rhythm asymmetrically!) */}
          <Reveal delayMs={180}>
            <article className="group mt-6 flex flex-col items-center justify-between gap-6 rounded-container border border-line-subtle bg-elevated p-6 shadow-sm transition-all hover:border-brand-primary/40 sm:flex-row sm:p-8">
              <div className="flex flex-col items-center gap-6 sm:flex-row">
                <div className="transition-transform duration-500 group-hover:scale-105">
                  <SafetyShieldIllustration />
                </div>
                <div className="max-w-lg text-center sm:text-left">
                  <span className="inline-flex rounded-full bg-tint px-3 py-1 text-xs font-bold text-ink-accent">
                    Safety Engineered In
                  </span>
                  <h3 className="mt-2.5 font-display text-2xl font-extrabold tracking-tight text-ink-primary">
                    4-digit pickup PIN &amp; live WhatsApp route share.
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                    Built with structured driver onboarding, document verification, and automated
                    expiry tracking. Share your live route link with family in one tap — no app
                    install required.
                  </p>
                </div>
              </div>

              <Link
                href="/track/demo-lagos-ride"
                className="inline-flex min-h-[46px] shrink-0 items-center gap-2 rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink-primary transition-colors hover:border-brand-primary hover:text-ink-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
              >
                <Radio className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                <span>Preview Live Share</span>
              </Link>
            </article>
          </Reveal>
        </section>

        {/* 3. SCULPTURAL VELOCITY CUTOUT BAND + 3D TILTED SUPER-APP PHONE SHOWCASE */}
        <VelocityCutoutBand />

        {/* 4. MONUMENTAL WATERMARK MISSION SECTION (inDrive-inspired Sculptural Backdrop) */}
        <section className="relative overflow-hidden py-20 lg:py-28">
          {/* Oversized Sculptural Electric-Blue Velocity Emblem behind centered typography */}
          <svg
            viewBox="0 0 360 320"
            fill="none"
            className="pointer-events-none absolute left-1/2 top-1/2 h-[300px] w-[340px] -translate-x-1/2 -translate-y-1/2 opacity-20 dark:opacity-25 sm:h-[360px] sm:w-[400px]"
            aria-hidden="true"
          >
            <path
              d="M52 292 C78 176, 134 114, 246 108 C294 106, 316 74, 286 44 C252 12, 166 18, 108 32"
              stroke="url(#ryvvBackdropGrad)"
              strokeWidth="44"
              strokeLinecap="round"
            />
            <path
              d="M178 168 L284 292"
              stroke="#18A0FB"
              strokeWidth="44"
              strokeLinecap="round"
            />
            <defs>
              <linearGradient id="ryvvBackdropGrad" x1="52" y1="292" x2="300" y2="24" gradientUnits="userSpaceOnUse">
                <stop stopColor="#0B4FD9" />
                <stop offset="1" stopColor="#18A0FB" />
              </linearGradient>
            </defs>
          </svg>

          <Reveal className="relative mx-auto max-w-4xl px-4 text-center sm:px-6">
            <span className="inline-flex rounded-full border border-line-subtle bg-surface px-4 py-1 text-xs font-bold text-ink-secondary">
              Mission
            </span>
            <h2 className="mt-5 font-display text-3xl font-extrabold tracking-tight text-ink-primary sm:text-5xl lg:leading-[1.08]">
              Driving a fairer, safer way for Nigerian cities to move.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-ink-secondary sm:text-base">
              Built from the ground up for transparency — clear driver earnings breakdowns,
              flexible fair-ride pricing, and direct Cash or Paystack ride payments without hidden
              card holds.
            </p>

            <dl className="mt-12 grid grid-cols-1 gap-8 sm:grid-cols-3">
              <div>
                <dt className="font-display text-4xl font-extrabold tracking-tight text-ink-primary sm:text-5xl">
                  Lagos
                </dt>
                <dd className="mt-1.5 text-sm font-medium text-ink-muted">
                  Initial launch market · Abuja planned
                </dd>
              </div>
              <div>
                <dt className="font-display text-4xl font-extrabold tabular-nums tracking-tight text-ink-accent sm:text-5xl">
                  4-Digit
                </dt>
                <dd className="mt-1.5 text-sm font-medium text-ink-muted">
                  Pickup PIN &amp; live route sharing
                </dd>
              </div>
              <div>
                <dt className="font-display text-4xl font-extrabold tracking-tight text-ink-primary sm:text-5xl">
                  Clear
                </dt>
                <dd className="mt-1.5 text-sm font-medium text-ink-muted">
                  Upfront fares &amp; transparent driver earnings
                </dd>
              </div>
            </dl>
          </Reveal>
        </section>

        {/* 5. MIDNIGHT RUNWAY DOWNLOAD & DRIVER ANCHOR (Official Store Badges + Floating 3D Fleet) */}
        <section id="drive" className="mx-auto max-w-6xl px-4 pb-20 sm:px-6 lg:pb-24">
          <div
            id="download"
            className="relative overflow-hidden rounded-[32px] bg-[#040814] px-6 py-12 text-white shadow-2xl sm:px-12 lg:py-16"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage:
                  "radial-gradient(600px 380px at 0% 0%, rgba(11, 79, 217, 0.45), transparent 70%), radial-gradient(620px 380px at 100% 100%, rgba(24, 160, 251, 0.28), transparent 72%)"
              }}
            />

            <div className="relative grid items-center gap-10 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 items-center justify-center rounded-card bg-white p-1.5 shadow-lg">
                    <Image
                      src="/ryvv-logo.png"
                      alt="RYVV"
                      width={40}
                      height={40}
                      className="h-full w-full object-contain"
                    />
                  </span>
                  <div>
                    <p className="font-display text-lg font-extrabold leading-none text-white">
                      {RYVV_BRAND.name}
                    </p>
                    <p className="mt-1 text-xs font-medium text-[#38BDF8]">{RYVV_BRAND.tagline}</p>
                  </div>
                </div>

                <h2 className="mt-6 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                  Two dedicated apps. Early access now open.
                </h2>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                  Register for early access to <strong className="text-white">RYVV</strong> for
                  passengers or apply to onboard on{" "}
                  <strong className="text-white">RYVV Driver</strong> — built with Midnight Runway
                  night mode, itemized earnings breakdowns, and Cash &amp; Paystack ride payment
                  support (settlement timings subject to provider terms).
                </p>

                <StoreBadges className="mt-7" />
              </div>

              {/* Floating 3D Fleet Composition — Clean separation, zero overlap on mobile & desktop */}
              <div className="relative flex items-center justify-center lg:col-span-5">
                <div className="grid w-full max-w-md grid-cols-2 items-end gap-4 sm:gap-6">
                  <div className="animate-ryvv-float flex flex-col items-center">
                    <Image
                      src="/fleet/go.webp"
                      alt="RYVV Go 3D Vehicle"
                      width={360}
                      height={259}
                      className="h-auto w-full max-w-[155px] drop-shadow-[0_24px_30px_rgba(24,160,251,0.3)] sm:max-w-[210px]"
                    />
                    <span className="mt-2 text-[11px] font-semibold tracking-wide text-slate-400">
                      RYVV Go (Launch Tier)
                    </span>
                  </div>
                  <div
                    className="animate-ryvv-float flex flex-col items-center"
                    style={{ animationDelay: "1.2s" }}
                  >
                    <Image
                      src="/fleet/executive.webp"
                      alt="RYVV Executive 3D Vehicle"
                      width={360}
                      height={245}
                      className="h-auto w-full max-w-[155px] drop-shadow-[0_24px_30px_rgba(11,79,217,0.45)] sm:max-w-[210px]"
                    />
                    <span className="mt-2 text-[11px] font-semibold tracking-wide text-slate-400">
                      RYVV Executive (Planned)
                    </span>
                  </div>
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

          <div className="flex flex-col items-start gap-2 sm:items-end">
            <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-ink-secondary">
              <Link href="/early-access?role=rider" className="hover:text-ink-accent">
                Rider Early Access
              </Link>
              <Link href="/early-access?role=driver" className="hover:text-ink-accent">
                Driver Registration
              </Link>
              <Link href="/early-access?role=fleet" className="hover:text-ink-accent">
                Fleet Partners
              </Link>
              <Link href="/privacy" className="hover:text-ink-accent">
                Privacy
              </Link>
              <Link href="/terms" className="hover:text-ink-accent">
                Terms
              </Link>
              <Link href="/delete-account" className="hover:text-ink-accent">
                Delete Account
              </Link>
            </div>
            <p className="text-xs text-ink-muted">
              © {new Date().getFullYear()} RYVV Technologies Limited. Launching first in Lagos,
              Nigeria (Abuja planned).
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

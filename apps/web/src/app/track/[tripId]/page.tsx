import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Car, MapPin, Navigation, PhoneCall, Radio, ShieldCheck } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: "Live Trip Safety Share",
  description: "Real-time RYVV trip safety tracking link shared by a passenger.",
  robots: { index: false, follow: false }
};

export default async function TrackTripPage({
  params
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;

  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      <SiteHeader />

      <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-ink-secondary transition-colors hover:text-ink-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to RYVV</span>
        </Link>

        <div className="mt-4 rounded-container border border-line-subtle bg-elevated p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
            <div>
              <p className="font-mono text-xs font-medium text-ink-muted">TRIP #{tripId}</p>
              <h1 className="mt-1 font-display text-2xl font-extrabold text-ink-primary">
                Live Trip Safety Share
              </h1>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              Encrypted Live Link
            </span>
          </div>

          <div className="mt-5 space-y-3 rounded-card border border-line-subtle bg-surface p-4">
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
              <div>
                <p className="text-xs font-medium text-ink-muted">Pickup</p>
                <p className="text-sm font-semibold text-ink-primary">
                  Lekki Phase 1 Gate, Lagos
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Navigation className="mt-0.5 h-4 w-4 shrink-0 text-brand-sky" aria-hidden="true" />
              <div>
                <p className="text-xs font-medium text-ink-muted">Destination</p>
                <p className="text-sm font-semibold text-ink-primary">
                  Adeola Odeku Street, Victoria Island
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between rounded-card border border-line-subtle bg-surface p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-input bg-tint text-ink-accent">
                <Car className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-ink-primary">Verified RYVV Driver</p>
                <p className="font-mono text-xs text-ink-muted">Toyota Corolla · Blue · KJA-49201</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              KYC Active
            </span>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-card border border-red-500/25 bg-red-500/10 p-4">
            <div>
              <p className="text-sm font-bold text-red-700 dark:text-red-300">
                24/7 RYVV Safety Desk
              </p>
              <p className="text-xs text-ink-secondary">
                This tracking link expires automatically when the ride completes.
              </p>
            </div>
            <a
              href="tel:112"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-red-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
            >
              <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Emergency 112</span>
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}

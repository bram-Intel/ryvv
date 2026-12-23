import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, MapPin, ShieldCheck } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { EarlyAccessForm, type EarlyAccessRole } from "@/components/EarlyAccessForm";

export const metadata: Metadata = {
  title: "Early Access & Partner Registration",
  description:
    "Register for RYVV Lagos early access as a passenger, driver partner, or fleet owner. Abuja expansion waitlist open."
};

function normalizeRole(raw: string | string[] | undefined): EarlyAccessRole {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === "driver" || value === "fleet" || value === "rider") {
    return value;
  }
  return "rider";
}

export default async function EarlyAccessPage({
  searchParams
}: {
  searchParams: Promise<{ role?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialRole = normalizeRole(params.role);

  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      <SiteHeader />

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-16">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-ink-secondary transition-colors hover:text-ink-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to RYVV</span>
        </Link>

        <div className="mt-4 grid gap-10 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-tint px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-ink-accent">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              Lagos Launch · Abuja Planned
            </span>

            <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-ink-primary sm:text-4xl lg:leading-[1.1]">
              Join RYVV before commercial launch.
            </h1>

            <p className="mt-3 text-sm leading-relaxed text-ink-secondary sm:text-base">
              We are launching first with <strong className="text-ink-primary">RYVV Go</strong> in
              Lagos, followed by Abuja and expanded ride tiers. Pre-register today to receive launch
              access or driver onboarding updates from{" "}
              <strong className="text-ink-primary">RYVV Technologies Limited</strong>.
            </p>

            <ul className="mt-6 space-y-3 text-sm text-ink-secondary">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
                <span>
                  <strong className="text-ink-primary">Passengers:</strong> Priority Lagos app
                  download invite when iOS &amp; Android builds go live.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
                <span>
                  <strong className="text-ink-primary">Drivers:</strong> Transparent itemized trip
                  earnings, structured onboarding, and flexible fare tools.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
                <span>
                  <strong className="text-ink-primary">Fleet Owners:</strong> Direct partner
                  coordination for multi-vehicle onboarding in Lagos.
                </span>
              </li>
            </ul>

            <div className="mt-7 rounded-card border border-line-subtle bg-surface p-4 text-xs leading-relaxed text-ink-muted">
              <p className="flex items-center gap-1.5 font-semibold text-ink-primary">
                <ShieldCheck className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                Commercial Launch &amp; Privacy Notice
              </p>
              <p className="mt-1.5">
                RYVV is completing pre-launch preparations and onboarding workflows. Your details
                are used solely to coordinate launch invitations and onboarding updates.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7">
            <EarlyAccessForm initialRole={initialRole} />
          </div>
        </div>
      </main>

      <footer className="border-t border-line-subtle bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-8 sm:flex-row sm:items-center sm:px-6">
          <p className="text-xs text-ink-muted">
            © {new Date().getFullYear()} RYVV Technologies Limited. Launching first in Lagos,
            Nigeria (Abuja planned).
          </p>
          <Link href="/" className="text-xs font-semibold text-ink-accent hover:underline">
            ryvv.net
          </Link>
        </div>
      </footer>
    </div>
  );
}

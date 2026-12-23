"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Building2, Car, CheckCircle2, User } from "lucide-react";

export type EarlyAccessRole = "rider" | "driver" | "fleet";

const ROLE_OPTIONS: {
  id: EarlyAccessRole;
  label: string;
  headline: string;
  blurb: string;
  icon: typeof User;
}[] = [
  {
    id: "rider",
    label: "Passenger",
    headline: "Join Lagos Rider Early Access",
    blurb:
      "Be first to receive an invite when RYVV Go opens for passengers in Lagos (and join the Abuja expansion waitlist).",
    icon: User
  },
  {
    id: "driver",
    label: "Driver Partner",
    headline: "Register as a RYVV Driver Partner",
    blurb:
      "Pre-register your vehicle and driver details ahead of our Lagos onboarding cohort. Itemized earnings & transparent payouts.",
    icon: Car
  },
  {
    id: "fleet",
    label: "Fleet Owner",
    headline: "Register Your Fleet with RYVV",
    blurb:
      "Onboard multiple vehicles under one fleet partner profile for our Lagos commercial launch.",
    icon: Building2
  }
];

export function EarlyAccessForm({ initialRole }: { initialRole: EarlyAccessRole }) {
  const [role, setRole] = useState<EarlyAccessRole>(initialRole);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState<"Lagos" | "Abuja (Waitlist)">("Lagos");
  const [area, setArea] = useState("");
  const [vehicleInfo, setVehicleInfo] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [fleetSize, setFleetSize] = useState("2-5 vehicles");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const activeRole = ROLE_OPTIONS.find((item) => item.id === role) ?? ROLE_OPTIONS[0]!;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/early-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          fullName,
          email,
          phone,
          city,
          area,
          vehicleInfo: role === "driver" ? vehicleInfo : undefined,
          companyName: role === "fleet" ? companyName : undefined,
          fleetSize: role === "fleet" ? fleetSize : undefined
        })
      });

      const payload = (await response.json()) as {
        ok?: boolean;
        referenceId?: string;
        error?: string;
      };

      if (!response.ok || !payload.ok || !payload.referenceId) {
        setError(payload.error ?? "Unable to submit registration right now. Please try again.");
        return;
      }

      setSubmittedRef(payload.referenceId);
    } catch {
      setError("Network error while submitting. Please check your connection and retry.");
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedRef) {
    return (
      <div className="rounded-container border border-line-brand bg-elevated p-6 shadow-xl shadow-brand-primary/5 sm:p-8">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-2xl font-extrabold text-ink-primary">
          Registration received
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
          Thank you, <strong className="text-ink-primary">{fullName}</strong>. Your{" "}
          <strong className="text-ink-primary">{activeRole.label}</strong> registration for{" "}
          <strong className="text-ink-primary">{city}</strong> has been logged with RYVV
          Technologies Limited.
        </p>

        <div className="mt-5 rounded-card border border-line-subtle bg-surface px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Reference Number
          </p>
          <p className="mt-0.5 font-mono text-base font-bold text-ink-accent">{submittedRef}</p>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-ink-muted">
          Our operations team will contact you at <span className="font-medium">{email}</span> ahead
          of onboarding and app store launch.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setSubmittedRef(null);
              setFullName("");
              setEmail("");
              setPhone("");
              setArea("");
              setVehicleInfo("");
              setCompanyName("");
            }}
            className="inline-flex min-h-[44px] items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink-primary transition-colors hover:border-brand-primary hover:text-ink-accent"
          >
            Submit another registration
          </button>
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center text-sm font-semibold text-ink-accent hover:underline"
          >
            Return to ryvv.net
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-container border border-line-subtle bg-elevated p-6 shadow-xl shadow-brand-primary/5 sm:p-8">
      {/* Role Selector Tabs */}
      <div
        role="tablist"
        aria-label="Registration category"
        className="grid grid-cols-3 gap-2 rounded-card bg-surface p-1.5"
      >
        {ROLE_OPTIONS.map((option) => {
          const Icon = option.icon;
          const active = option.id === role;
          return (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setRole(option.id);
                setError(null);
              }}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-input px-2 py-2 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary sm:flex-row sm:gap-2 sm:text-sm ${
                active
                  ? "bg-brand-primary text-white shadow-sm"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{option.label}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-6">
        <h2 className="font-display text-xl font-extrabold tracking-tight text-ink-primary sm:text-2xl">
          {activeRole.headline}
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">{activeRole.blurb}</p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ea-name" className="block text-xs font-semibold text-ink-primary">
              Full Name
            </label>
            <input
              id="ea-name"
              type="text"
              required
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Chinedu Okafor"
              className="mt-1.5 h-12 w-full rounded-input border border-line-strong bg-surface px-3.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/25"
            />
          </div>

          <div>
            <label htmlFor="ea-phone" className="block text-xs font-semibold text-ink-primary">
              WhatsApp / Phone Number
            </label>
            <input
              id="ea-phone"
              type="tel"
              required
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+234 800 000 0000"
              className="mt-1.5 h-12 w-full rounded-input border border-line-strong bg-surface px-3.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/25"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ea-email" className="block text-xs font-semibold text-ink-primary">
              Email Address
            </label>
            <input
              id="ea-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1.5 h-12 w-full rounded-input border border-line-strong bg-surface px-3.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/25"
            />
          </div>

          <div>
            <label htmlFor="ea-city" className="block text-xs font-semibold text-ink-primary">
              Target Market
            </label>
            <select
              id="ea-city"
              value={city}
              onChange={(e) =>
                setCity(e.target.value === "Abuja (Waitlist)" ? "Abuja (Waitlist)" : "Lagos")
              }
              className="mt-1.5 h-12 w-full rounded-input border border-line-strong bg-surface px-3.5 text-sm text-ink-primary focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/25"
            >
              <option value="Lagos">Lagos (Initial Launch)</option>
              <option value="Abuja (Waitlist)">Abuja (Planned Expansion Waitlist)</option>
            </select>
          </div>
        </div>

        {role === "rider" && (
          <div>
            <label htmlFor="ea-area" className="block text-xs font-semibold text-ink-primary">
              Primary Area / Corridor (Optional)
            </label>
            <input
              id="ea-area"
              type="text"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="e.g., Lekki Phase 1, Victoria Island, Ikeja, Yaba"
              className="mt-1.5 h-12 w-full rounded-input border border-line-strong bg-surface px-3.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/25"
            />
          </div>
        )}

        {role === "driver" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ea-vehicle" className="block text-xs font-semibold text-ink-primary">
                Vehicle Year, Make &amp; Model
              </label>
              <input
                id="ea-vehicle"
                type="text"
                required
                value={vehicleInfo}
                onChange={(e) => setVehicleInfo(e.target.value)}
                placeholder="e.g., 2016 Toyota Corolla"
                className="mt-1.5 h-12 w-full rounded-input border border-line-strong bg-surface px-3.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/25"
              />
            </div>
            <div>
              <label htmlFor="ea-driver-area" className="block text-xs font-semibold text-ink-primary">
                Operating Zone (Optional)
              </label>
              <input
                id="ea-driver-area"
                type="text"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="e.g., Mainland / Island / Airport"
                className="mt-1.5 h-12 w-full rounded-input border border-line-strong bg-surface px-3.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/25"
              />
            </div>
          </div>
        )}

        {role === "fleet" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ea-company" className="block text-xs font-semibold text-ink-primary">
                Fleet / Company Name
              </label>
              <input
                id="ea-company"
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g., Atlantic Mobility Partners"
                className="mt-1.5 h-12 w-full rounded-input border border-line-strong bg-surface px-3.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/25"
              />
            </div>
            <div>
              <label htmlFor="ea-fleet-size" className="block text-xs font-semibold text-ink-primary">
                Number of Vehicles
              </label>
              <select
                id="ea-fleet-size"
                value={fleetSize}
                onChange={(e) => setFleetSize(e.target.value)}
                className="mt-1.5 h-12 w-full rounded-input border border-line-strong bg-surface px-3.5 text-sm text-ink-primary focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/25"
              >
                <option value="2-5 vehicles">2–5 vehicles</option>
                <option value="6-15 vehicles">6–15 vehicles</option>
                <option value="16-50 vehicles">16–50 vehicles</option>
                <option value="50+ vehicles">50+ vehicles</option>
              </select>
            </div>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-input border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300"
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="ryvv-cta-gradient inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold text-white shadow-lg shadow-brand-primary/25 transition-transform active:scale-[0.99] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
        >
          <span>{submitting ? "Submitting..." : `Submit ${activeRole.label} Registration`}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>

        <p className="text-center text-xs text-ink-muted">
          Pre-launch registration handled by RYVV Technologies Limited. Driver onboarding is subject
          to document verification and applicable Lagos transport approvals.
        </p>
      </form>
    </div>
  );
}

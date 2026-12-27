"use client";

import Image from "next/image";
import { useState } from "react";
import { ArrowRight, KeyRound, Mail, MessageSquare, ShieldCheck } from "lucide-react";
import type { OtpChannel } from "@ryvv/shared";
import { RYVV_BRAND } from "@ryvv/ui-tokens";
import { requestOtp, verifyOtp, type AdminSession } from "@/lib/admin-api";
import { ThemeToggle } from "./ThemeToggle";

const ALLOWED_PORTAL_ROLES = new Set(["ADMIN", "OPS", "FINANCE"]);

export function AdminAuthGate({ onAuthenticated }: { onAuthenticated: (s: AdminSession) => void }) {
  const [channel, setChannel] = useState<OtpChannel>("EMAIL");
  const [target, setTarget] = useState("admin@ryvv.app");
  const [step, setStep] = useState<"REQUEST" | "VERIFY">("REQUEST");
  const [code, setCode] = useState("");
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await requestOtp(channel, target.trim());
      setStep("VERIFY");
      if (res.devOtpCode) {
        setDevCodeHint(res.devOtpCode);
        setCode(res.devOtpCode);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await verifyOtp(channel, target.trim(), code.trim());
      if (!ALLOWED_PORTAL_ROLES.has(session.user.role)) {
        throw new Error(`Role '${session.user.role}' is not authorized for RYVV Command.`);
      }
      onAuthenticated(session);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-canvas px-4 py-12">
      {/* Subtle Velocity Runway Radial Aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-brand-primary/10 blur-3xl dark:bg-sky-500/10"
      />

      <div className="fixed right-5 top-5 z-10">
        <ThemeToggle />
      </div>

      <div className="relative w-full max-w-[440px] rounded-[28px] border border-line-subtle bg-surface/95 p-8 shadow-2xl shadow-brand-primary/5 backdrop-blur-xl">
        <div className="flex items-center gap-3.5">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white p-1.5 shadow-sm ring-1 ring-black/5">
            <Image
              src="/ryvv-logo.png"
              alt="RYVV"
              width={44}
              height={44}
              priority
              className="h-full w-full object-contain"
            />
          </span>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-ink-accent">
              RYVV COMMAND
            </p>
            <h1 className="font-display text-xl font-extrabold tracking-tight text-ink-primary">
              Operations Console
            </h1>
          </div>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-ink-muted">
          Authorized access for RYVV Technologies Limited — live fleet dispatch, KYC verification,
          commission governance, and zero-sum ledger oversight.
        </p>

        {/* Segmented Channel Switcher */}
        <div className="mt-6 grid grid-cols-2 gap-1.5 rounded-2xl border border-line-subtle bg-canvas p-1.5">
          {(
            [
              { id: "EMAIL", label: "Email OTP", icon: Mail },
              { id: "WHATSAPP", label: "WhatsApp OTP", icon: MessageSquare }
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = channel === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setChannel(item.id);
                  setStep("REQUEST");
                  setDevCodeHint(null);
                  setError(null);
                  setTarget(item.id === "EMAIL" ? "admin@ryvv.app" : "+2348000000001");
                }}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-all ${
                  active
                    ? "bg-tint text-ink-accent ring-1 ring-line-brand shadow-sm"
                    : "text-ink-muted hover:text-ink-primary"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>

        {step === "REQUEST" ? (
          <form onSubmit={handleRequestOtp} className="mt-5 space-y-4">
            <div className="rounded-2xl border border-line-strong bg-canvas px-4 py-3 transition-colors focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-brand-primary/20">
              <label className="block">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-ink-muted">
                  {channel === "EMAIL" ? "ADMIN EMAIL ADDRESS" : "REGISTERED PHONE (E.164)"}
                </span>
                <input
                  type={channel === "EMAIL" ? "email" : "tel"}
                  required
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder={channel === "EMAIL" ? "admin@ryvv.app" : "+2348000000001"}
                  className="mt-1 w-full bg-transparent text-base font-bold text-ink-primary placeholder:text-ink-muted/60 focus:outline-none"
                />
              </label>
            </div>

            {error && (
              <p className="rounded-2xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-semibold text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="ryvv-cta-gradient flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-bold text-white shadow-lg shadow-brand-primary/25 transition-transform active:scale-[0.985] disabled:opacity-60"
            >
              <span>{loading ? "Sending code..." : "Send Verification Code"}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
            {devCodeHint && (
              <div className="flex items-center justify-between rounded-2xl border border-line-brand bg-tint px-4 py-3 text-xs">
                <span className="font-semibold text-ink-secondary">Dev Bypass OTP</span>
                <span className="font-mono text-base font-extrabold tracking-[0.25em] text-ink-accent">
                  {devCodeHint}
                </span>
              </div>
            )}

            <div className="rounded-2xl border border-line-strong bg-canvas px-4 py-3 focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-brand-primary/20">
              <label className="block">
                <span className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.12em] text-ink-muted">
                  <KeyRound className="h-3 w-3 text-ink-accent" aria-hidden="true" />
                  6-DIGIT VERIFICATION CODE
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="• • • • • •"
                  className="mt-1 w-full bg-transparent font-mono text-2xl font-extrabold tracking-[0.35em] text-ink-primary focus:outline-none"
                />
              </label>
            </div>

            {error && (
              <p className="rounded-2xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-semibold text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || code.length !== 6}
              className="ryvv-cta-gradient flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-bold text-white shadow-lg shadow-brand-primary/25 transition-transform active:scale-[0.985] disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>{loading ? "Verifying..." : "Enter RYVV Command"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setStep("REQUEST");
                setError(null);
              }}
              className="w-full py-1 text-center text-xs font-semibold text-ink-muted transition-colors hover:text-ink-primary"
            >
              ← Use a different email or phone
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-[11px] font-medium text-ink-muted">
          {RYVV_BRAND.name} Technologies Limited · {RYVV_BRAND.tagline}
        </p>
      </div>
    </div>
  );
}

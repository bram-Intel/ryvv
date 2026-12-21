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
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="fixed right-4 top-4">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md rounded-container border border-line-subtle bg-surface p-7 shadow-xl shadow-brand-primary/5 sm:p-8">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-input bg-white p-1.5 shadow-sm ring-1 ring-black/5">
            <Image
              src="/ryvv-logo.png"
              alt="RYVV"
              width={40}
              height={40}
              priority
              className="h-full w-full object-contain"
            />
          </span>
          <div>
            <p className="font-display text-lg font-extrabold leading-none text-ink-primary">
              {RYVV_BRAND.name} Command
            </p>
            <p className="mt-1 text-xs font-medium text-ink-muted">
              Operations · KYC · Financial Ledger
            </p>
          </div>
        </div>

        {/* Channel Switcher (Email or WhatsApp OTP) */}
        <div className="mt-6 grid grid-cols-2 gap-2 rounded-input border border-line-subtle bg-canvas p-1">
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
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? "bg-brand-primary text-white shadow-sm"
                    : "text-ink-secondary hover:text-ink-primary"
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
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                {channel === "EMAIL" ? "Admin Email Address" : "Registered Phone (E.164)"}
              </span>
              <input
                type={channel === "EMAIL" ? "email" : "tel"}
                required
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder={channel === "EMAIL" ? "admin@ryvv.app" : "+2348000000001"}
                className="min-h-[46px] w-full rounded-input border border-line-strong bg-canvas px-3.5 text-sm font-medium text-ink-primary focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/25"
              />
            </label>

            {error && (
              <p className="rounded-input border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="ryvv-cta-gradient flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold text-white shadow-md transition-opacity disabled:opacity-60"
            >
              <span>{loading ? "Sending code..." : "Send Verification Code"}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
            {devCodeHint && (
              <div className="flex items-center justify-between rounded-input border border-line-brand bg-tint px-3.5 py-2.5 text-xs">
                <span className="font-medium text-ink-secondary">Dev Bypass OTP:</span>
                <span className="font-mono text-sm font-bold tracking-widest text-ink-accent">
                  {devCodeHint}
                </span>
              </div>
            )}

            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
                <KeyRound className="h-3.5 w-3.5 text-brand-primary" aria-hidden="true" />
                6-Digit Verification Code
              </span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="min-h-[48px] w-full rounded-input border border-line-strong bg-canvas px-3.5 text-center font-mono text-lg font-bold tracking-[0.35em] text-ink-primary focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/25"
              />
            </label>

            {error && (
              <p className="rounded-input border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || code.length !== 6}
              className="ryvv-cta-gradient flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold text-white shadow-md transition-opacity disabled:opacity-60"
            >
              <span>{loading ? "Verifying..." : "Sign in to Command"}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                setStep("REQUEST");
                setError(null);
              }}
              className="w-full text-center text-xs font-semibold text-ink-muted hover:text-ink-primary"
            >
              Use a different email or phone
            </button>
          </form>
        )}

        <p className="mt-6 flex items-center justify-center gap-1.5 border-t border-line-subtle pt-4 text-[11px] text-ink-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          Protected by RBAC + rotated refresh sessions
        </p>
      </div>
    </div>
  );
}

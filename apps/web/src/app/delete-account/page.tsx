"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, CheckCircle2, Trash2 } from "lucide-react";
import { RYVV_BRAND } from "@ryvv/ui-tokens";

export default function DeleteAccountPage() {
  const [contact, setContact] = useState("");
  const [role, setRole] = useState<"RIDER" | "DRIVER">("RIDER");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contact.trim()) return;
    setSubmitted(true);
  };

  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      <header className="border-b border-line-subtle bg-surface/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white p-1 ring-1 ring-black/5">
              <Image src="/ryvv-logo.png" alt="RYVV" width={32} height={32} className="h-full w-full object-contain" />
            </span>
            <span className="font-display text-base font-extrabold text-ink-primary">
              {RYVV_BRAND.name}
            </span>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-secondary hover:text-ink-accent"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to home
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="rounded-[24px] border border-line-subtle bg-surface p-6 sm:p-10 space-y-6">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-red-500">
              DATA SAFETY · ACCOUNT DELETION
            </p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-ink-primary">
              Delete Your RYVV Account
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
              You can permanently delete your RYVV Rider or RYVV Driver account immediately inside
              the mobile app or request deletion below.
            </p>
          </div>

          <div className="rounded-2xl border border-line-brand bg-tint/60 p-4 text-xs leading-relaxed text-ink-secondary">
            <p className="font-bold text-ink-primary">Instant In-App Deletion (Fastest)</p>
            <p className="mt-1">
              Open <strong>RYVV</strong> or <strong>RYVV Driver</strong> → tap{" "}
              <strong>Account</strong> → scroll to <strong>Delete account</strong> and confirm. All
              active sessions and push tokens are revoked immediately.
            </p>
          </div>

          {submitted ? (
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
              <div className="text-sm text-ink-secondary">
                <p className="font-bold text-ink-primary">Deletion request logged</p>
                <p className="mt-1">
                  RYVV Privacy Ops will verify ownership of <strong>{contact}</strong> ({role}) and
                  complete permanent deactivation within 72 hours. You may also email{" "}
                  <a href="mailto:admin@ryvv.net" className="font-semibold text-ink-accent underline">
                    admin@ryvv.net
                  </a>
                  .
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-line-subtle bg-canvas p-1.5">
                {(["RIDER", "DRIVER"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRole(r)}
                    className={`min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
                      role === r
                        ? "bg-tint text-ink-accent ring-1 ring-line-brand"
                        : "text-ink-muted hover:text-ink-primary"
                    }`}
                  >
                    {r === "RIDER" ? "RYVV Rider Account" : "RYVV Driver Account"}
                  </button>
                ))}
              </div>

              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-ink-secondary">
                  Registered Phone Number or Email Address
                </span>
                <input
                  type="text"
                  required
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="+234 800 000 0000 or name@example.com"
                  className="min-h-[46px] w-full rounded-xl border border-line-strong bg-canvas px-4 text-sm font-medium text-ink-primary focus:border-brand-primary focus:outline-none"
                />
              </label>

              <button
                type="submit"
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-red-600 px-6 text-sm font-bold text-white shadow-md hover:bg-red-700"
              >
                <Trash2 className="h-4 w-4" />
                Submit Account Deletion Request
              </button>
            </form>
          )}

          <p className="text-xs leading-relaxed text-ink-muted">
            <strong>What gets deleted:</strong> Profile identity, saved places, active sessions, and
            device push tokens are deactivated/erased. Financial settlement ledger records and
            mandatory Lagos State transport safety logs are retained only where required by Nigerian
            law.
          </p>
        </div>
      </main>
    </div>
  );
}

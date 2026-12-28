import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { RYVV_BRAND } from "@ryvv/ui-tokens";

export const metadata: Metadata = {
  title: `Terms of Service — ${RYVV_BRAND.name}`,
  description:
    "Terms governing rider bookings, driver partnerships, fair-offer pricing, safety PINs, and payments on RYVV Technologies Limited."
};

export default function TermsOfServicePage() {
  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      <header className="border-b border-line-subtle bg-surface/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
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

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="rounded-[24px] border border-line-subtle bg-surface p-6 sm:p-10 space-y-7">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-ink-accent">
              RYVV TECHNOLOGIES LIMITED
            </p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-ink-primary">
              Terms of Service
            </h1>
            <p className="mt-2 text-xs text-ink-muted">
              Effective Date: December 2026 · Jurisdiction: Federal Republic of Nigeria (Lagos State Launch)
            </p>
          </div>

          <section className="space-y-2.5 text-sm leading-relaxed text-ink-secondary">
            <h2 className="font-display text-lg font-bold text-ink-primary">1. Platform Role</h2>
            <p>
              RYVV provides a digital mobility marketplace operated by{" "}
              <strong>RYVV Technologies Limited</strong> that connects passengers requesting
              transportation in Lagos with verified independent partner drivers.
            </p>
          </section>

          <section className="space-y-2.5 text-sm leading-relaxed text-ink-secondary">
            <h2 className="font-display text-lg font-bold text-ink-primary">
              2. Fares, Fair Offers &amp; Payments
            </h2>
            <p>
              Depending on the active city pricing mode, trips are booked either via transparent
              rider-driver fare proposals (subject to minimum fair-bid floors) or upfront distance
              and time estimates. Riders may pay directly to drivers via Cash / Transfer or in-app
              via Paystack (subject to applicable digital payment booking fees disclosed before
              booking).
            </p>
            <p>
              Partner drivers are shown itemized gross fare, applicable platform commission,
              mandatory state road levies, and estimated net earnings transparently prior to
              accepting trips.
            </p>
          </section>

          <section className="space-y-2.5 text-sm leading-relaxed text-ink-secondary">
            <h2 className="font-display text-lg font-bold text-ink-primary">
              3. Safety, 4-Digit PINs &amp; Conduct
            </h2>
            <p>
              Both riders and drivers must verify the 4-digit pickup security PIN before starting a
              ride. Drivers must maintain valid, unexpired Lagos State compliance documents and
              roadworthy vehicles meeting platform standards. Misuse, harassment, GPS spoofing, or
              fraudulent cancellations may result in immediate account suspension.
            </p>
          </section>

          <section className="space-y-2.5 text-sm leading-relaxed text-ink-secondary">
            <h2 className="font-display text-lg font-bold text-ink-primary">
              4. Cancellations, Disputes &amp; Support
            </h2>
            <p>
              Repeated last-minute cancellations or payment disputes are reviewed by RYVV
              Operations using trip telemetry, timestamps, and in-app chat records. Contact{" "}
              <a href="mailto:admin@ryvv.net" className="font-semibold text-ink-accent hover:underline">
                admin@ryvv.net
              </a>{" "}
              for support or billing inquiries.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}

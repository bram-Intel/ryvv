import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { RYVV_BRAND } from "@ryvv/ui-tokens";

export const metadata: Metadata = {
  title: `Privacy Policy — ${RYVV_BRAND.name}`,
  description:
    "How RYVV Technologies Limited collects, protects, and manages rider and driver personal data under the Nigeria Data Protection Act (NDPA)."
};

export default function PrivacyPolicyPage() {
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
              NDPA 2023 · PRIVACY POLICY
            </p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-ink-primary">
              RYVV Privacy Policy
            </h1>
            <p className="mt-2 text-xs text-ink-muted">
              Effective Date: December 2026 · Controller: RYVV Technologies Limited (Lagos, Nigeria)
            </p>
          </div>

          <section className="space-y-2.5 text-sm leading-relaxed text-ink-secondary">
            <h2 className="font-display text-lg font-bold text-ink-primary">1. Data We Collect</h2>
            <p>
              When you register or book rides on RYVV (Rider app) or drive on RYVV Driver, we
              collect only the information needed to provide safe transportation: your name, phone
              number, email address, trip pickup/dropoff coordinates, fare records, ratings, and
              support messages.
            </p>
            <p>
              For partner drivers in Lagos, we also collect mandatory state regulatory verification
              documents (Driver&apos;s License, NIN, LASDRI, LASRRA, Hackney Permit, Insurance, and
              Vehicle Registration) stored encrypted in private access-controlled object storage.
            </p>
          </section>

          <section className="space-y-2.5 text-sm leading-relaxed text-ink-secondary">
            <h2 className="font-display text-lg font-bold text-ink-primary">
              2. Location Permissions (Rider vs. Driver)
            </h2>
            <p>
              <strong>RYVV Rider App (Foreground Only):</strong> Accesses your location strictly
              while the app is open on screen to detect your pickup street, calculate routes, and
              show live arrival progress. The Rider app never collects background location.
            </p>
            <p>
              <strong>RYVV Driver App (Background Location While Online):</strong> Collects location
              data while you are toggled <em>Online</em> — including when the app is minimized or
              running alongside Google Maps/Waze — solely to match nearby Lagos ride requests,
              stream live ETA to assigned riders, and support safety monitoring. Location streaming
              stops immediately when you toggle <em>Offline</em>.
            </p>
          </section>

          <section className="space-y-2.5 text-sm leading-relaxed text-ink-secondary">
            <h2 className="font-display text-lg font-bold text-ink-primary">
              3. Payments, Communications &amp; Third-Party Processors
            </h2>
            <p>
              Card and digital bank payments are processed securely by <strong>Paystack</strong>;
              RYVV never stores raw card numbers or CVVs. Transactional verification codes and trip
              receipts are delivered via verified email/WhatsApp providers, and push notifications
              are delivered via Firebase Cloud Messaging (FCM) and Apple Push Notification service
              (APNs).
            </p>
          </section>

          <section className="space-y-2.5 text-sm leading-relaxed text-ink-secondary">
            <h2 className="font-display text-lg font-bold text-ink-primary">
              4. Data Retention, Security &amp; Account Deletion
            </h2>
            <p>
              All traffic is encrypted in transit via TLS/HTTPS. Access to driver KYC documents is
              strictly role-restricted and audit-logged. You may request permanent account deletion
              at any time inside the RYVV app (<strong>Account → Delete account</strong>) or via our{" "}
              <Link href="/delete-account" className="font-semibold text-ink-accent hover:underline">
                web account deletion page
              </Link>
              . Financial ledger entries and state transport safety records may be retained only as
              required by Nigerian tax and transport regulations.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-ink-secondary">
            <h2 className="font-display text-lg font-bold text-ink-primary">5. Contact Privacy Team</h2>
            <p>
              Questions or NDPA data requests can be directed to{" "}
              <a href="mailto:admin@ryvv.net" className="font-semibold text-ink-accent hover:underline">
                admin@ryvv.net
              </a>
              .
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}

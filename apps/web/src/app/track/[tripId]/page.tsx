import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { LiveTrackClient } from "./LiveTrackClient";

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

        <LiveTrackClient tripId={tripId} />
      </main>
    </div>
  );
}
